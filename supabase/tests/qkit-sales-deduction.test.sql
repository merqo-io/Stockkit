begin;
select no_plan();

-- StockKit's own CI has no merqo schema, so the event table is stubbed here
-- with the shape of merqo migration 0008.
create schema if not exists merqo;
create table if not exists merqo.kit_events (
  id         uuid primary key default gen_random_uuid(),
  vendor_id  uuid not null,
  kit_name   text not null,
  event_type text not null,
  event_data jsonb not null default '{}',
  created_at timestamptz not null default now()
);

insert into auth.users(id,instance_id,aud,role,email) values
('10000000-0000-4000-8000-000000000330','00000000-0000-0000-0000-000000000000','authenticated','authenticated','sales-a@test.local'),
('10000000-0000-4000-8000-000000000331','00000000-0000-0000-0000-000000000000','authenticated','authenticated','sales-b@test.local');
insert into stockkit.vendors(id,name) values
('10000000-0000-4000-8000-000000000330','Sales A'),
('10000000-0000-4000-8000-000000000331','Sales B');
insert into stockkit.vendor_entitlements(vendor_id,tier,issued_at) values
('10000000-0000-4000-8000-000000000330','paid',now());
insert into stockkit.products(id,vendor_id,name,unit_cost_cents,on_hand,created_at) values
('20000000-0000-4000-8000-000000000331','10000000-0000-4000-8000-000000000330','Bun',50,10,now() - interval '10 days'),
('20000000-0000-4000-8000-000000000332','10000000-0000-4000-8000-000000000330','Sauce',200,0.5,now() - interval '10 days'),
('20000000-0000-4000-8000-000000000333','10000000-0000-4000-8000-000000000331','Other',10,10,now() - interval '10 days');
update stockkit.stock_movements set created_at = now() - interval '10 days'
  where vendor_id in ('10000000-0000-4000-8000-000000000330','10000000-0000-4000-8000-000000000331');

create function pg_temp.a() returns uuid language sql immutable as
  $$ select '10000000-0000-4000-8000-000000000330'::uuid $$;
create function pg_temp.b() returns uuid language sql immutable as
  $$ select '10000000-0000-4000-8000-000000000331'::uuid $$;
create function pg_temp.booth() returns uuid language sql immutable as
  $$ select '30000000-0000-4000-8000-000000000330'::uuid $$;
create function pg_temp.ord(n int) returns uuid language sql immutable as
  $$ select ('40000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.evid(n int) returns uuid language sql immutable as
  $$ select ('50000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.burgers(q int) returns jsonb language sql immutable as
  $$ select jsonb_build_array(jsonb_build_object('menu_item_id', 'burger', 'qty', q)) $$;

-- One event, emitted the given number of minutes ago. A NULL items list gives
-- the fallback payload, which carries the order id only.
create function pg_temp.event(
  n int, kind text, order_n int, ago int, items jsonb,
  vendor uuid default pg_temp.a(), extra jsonb default '{}'
) returns void language sql as $$
  insert into merqo.kit_events(id, vendor_id, kit_name, event_type, event_data)
  values (pg_temp.evid(n), vendor, 'qkit', 'order_' || kind,
    case when items is null then jsonb_build_object('order_id', pg_temp.ord(order_n))
    else jsonb_build_object(
      'order_id', pg_temp.ord(order_n), 'booth_id', pg_temp.booth(), 'is_test', false,
      'emitted_at', now() - make_interval(mins => ago), 'items', items)
    end || extra);
$$;
create function pg_temp.stock(p int) returns numeric language sql security definer as $$
  select on_hand from stockkit.products
  where id = ('20000000-0000-4000-8000-' || lpad(p::text, 12, '0'))::uuid;
$$;
create function pg_temp.outcome(n int) returns text language sql security definer as $$
  select outcome from stockkit.qkit_sale_events where event_id = pg_temp.evid(n);
$$;
create function pg_temp.run(vendor uuid default pg_temp.a()) returns integer language sql as
  $$ select stockkit.apply_qkit_sales(vendor) $$;

insert into stockkit.qkit_item_links(vendor_id,booth_id,menu_item_id,product_id,qty_per_sale) values
(pg_temp.a(), pg_temp.booth(), 'burger', '20000000-0000-4000-8000-000000000331', 1),
(pg_temp.a(), pg_temp.booth(), 'burger', '20000000-0000-4000-8000-000000000332', 0.5),
(pg_temp.b(), pg_temp.booth(), 'burger', '20000000-0000-4000-8000-000000000333', 1);

-- Off by default.
select pg_temp.event(1, 'completed', 1, 50,
  pg_temp.burgers(2) || '[{"menu_item_id":"fries","qty":1},{"menu_item_id":"fries","qty":2}]'::jsonb);
select is(pg_temp.run(), 0, 'a vendor without settings has nothing applied');
select is(pg_temp.stock(331), 10::numeric, 'and keeps the stock');

insert into stockkit.qkit_sales_settings(vendor_id, enabled, enabled_at) values
(pg_temp.a(), true, now() - interval '1 day'),
(pg_temp.b(), false, now() - interval '1 day');
select pg_temp.event(2, 'completed', 2, 2 * 24 * 60, pg_temp.burgers(1));
select pg_temp.event(3, 'completed', 3, 10, pg_temp.burgers(1), pg_temp.b());

select is(pg_temp.run(), 1, 'only the event after enabled_at is processed');
select is(pg_temp.stock(331), 8::numeric, 'two burgers take two buns');
select is(pg_temp.stock(332), 0::numeric, 'sauce stops at zero');
select is(
  (select qty from stockkit.qkit_sale_shortfalls where event_id = pg_temp.evid(1)),
  0.5::numeric, 'the missing sauce is a shortfall');
select is(
  (select unlinked from stockkit.qkit_sale_events where event_id = pg_temp.evid(1)),
  jsonb_build_array(jsonb_build_object('booth_id', pg_temp.booth(), 'menu_item_id', 'fries', 'qty', 3)),
  'an unlinked item is recorded once with its total');
select is(
  (select array_agg(delta::text || '@' || unit_cost_cents order by delta) from stockkit.stock_movements
    where order_id = pg_temp.ord(1) and reason = 'sale'),
  array['-2@50', '-0.5@200'], 'sale movements carry the cost at that moment');
select is(pg_temp.outcome(2), null, 'an event before enabled_at is not recorded');
select is(pg_temp.run(), 0, 'a second run processes nothing');
select is(pg_temp.stock(331), 8::numeric, 'and deducts nothing');

select is(pg_temp.run(pg_temp.b()), 0, 'a disabled vendor is skipped');
select is(pg_temp.stock(333), 10::numeric, 'and keeps the stock');

select pg_temp.event(4, 'completed', 1, 45, pg_temp.burgers(2));
select pg_temp.run();
select is(pg_temp.outcome(4), 'duplicate', 'completed again while the sale is open');
select is(pg_temp.stock(331), 8::numeric, 'takes nothing more');

select pg_temp.event(5, 'uncompleted', 1, 40, pg_temp.burgers(2));
select pg_temp.run();
select is(pg_temp.stock(331), 10::numeric, 'undo returns the buns');
select is(pg_temp.stock(332), 0.5::numeric, 'undo returns only the sauce that was taken');
select isnt(
  (select reversed_at from stockkit.qkit_sale_shortfalls where event_id = pg_temp.evid(1)),
  null, 'the shortfall is stamped reversed');
select is(
  (select count(*)::int from stockkit.stock_movements r
    join stockkit.stock_movements s on s.id = r.reverses_movement_id
    where r.reason = 'sale_reversal' and r.delta = -s.delta and r.unit_cost_cents = s.unit_cost_cents
      and r.order_id = pg_temp.ord(1)),
  2, 'each reversal copies its sale');

select pg_temp.event(6, 'completed', 1, 35, pg_temp.burgers(2));
select pg_temp.run();
select is(pg_temp.stock(331), 8::numeric, 'redo deducts again');
select is(
  (select sum(delta) from stockkit.stock_movements
    where order_id = pg_temp.ord(1) and product_id = '20000000-0000-4000-8000-000000000331'),
  -2::numeric, 'complete, undo, complete nets one sale');

update stockkit.qkit_item_links set qty_per_sale = 3 where vendor_id = pg_temp.a();
select pg_temp.event(7, 'uncompleted', 1, 30, pg_temp.burgers(2));
select pg_temp.run();
select is(pg_temp.stock(331), 10::numeric, 'a link changed before undo does not distort it');
update stockkit.qkit_item_links set qty_per_sale = 1 where vendor_id = pg_temp.a();

-- The undo arrives first, then the completion that happened before it.
select pg_temp.event(8, 'uncompleted', 4, 20, pg_temp.burgers(1));
select pg_temp.run();
select pg_temp.event(9, 'completed', 4, 25, pg_temp.burgers(1));
select pg_temp.run();
select is(pg_temp.outcome(9), 'stale', 'an older event for the order is ignored');
select is(pg_temp.stock(331), 10::numeric, 'and takes nothing');

-- Inserted newest first: the batch runs in emitted order.
select pg_temp.event(10, 'uncompleted', 5, 15, pg_temp.burgers(1));
select pg_temp.event(11, 'completed', 5, 16, pg_temp.burgers(1));
select pg_temp.run();
select is(pg_temp.stock(331), 10::numeric, 'one batch applies an order in emitted order');
select is(pg_temp.outcome(11), 'applied', 'the completion ran first');
select ok(
  (select max(created_at) from stockkit.stock_movements
    where order_id = pg_temp.ord(5) and reason = 'sale')
  < (select min(created_at) from stockkit.stock_movements
    where order_id = pg_temp.ord(5) and reason = 'sale_reversal'),
  'history keeps a sale before its undo from the same run');

select pg_temp.event(12, 'completed', 6, 14, pg_temp.burgers(1), pg_temp.a(), '{"is_test":true}');
select pg_temp.event(13, 'completed', 7, 13, null);
select pg_temp.event(14, 'completed', 8, 12, '[]');
select pg_temp.event(15, 'completed', 9, 11, '[{"menu_item_id":"burger","qty":"abc"}]');
select pg_temp.event(16, 'completed', 10, 10, pg_temp.burgers(1));
select pg_temp.event(17, 'completed', 11, 9, pg_temp.burgers(1), pg_temp.a(), '{"order_id":"nope"}');
select is(pg_temp.run(), 6, 'a bad order does not stop the batch');
select is(pg_temp.outcome(12), 'test', 'a test order is recorded');
select is(pg_temp.outcome(13), 'no_items', 'a payload without items is recorded');
select is(pg_temp.outcome(14), 'applied', 'an empty list is applied');
select is(pg_temp.outcome(15), 'failed', 'a bad quantity is recorded as failed');
select ok(
  (select error is not null from stockkit.qkit_sale_events where event_id = pg_temp.evid(15)),
  'with its error');
select is(pg_temp.outcome(16), 'applied', 'the next order still applies');
select is(pg_temp.outcome(17), 'failed', 'a bad order id is recorded as failed');
select is(pg_temp.stock(331), 9::numeric, 'only the good order took stock');

-- Sale rows count in the rebuilt quantities and in neither waste nor restock.
select set_config('request.jwt.claim.sub', pg_temp.a()::text, true);
set local role authenticated;
select results_eq(
  $$ select day = (now() at time zone 'Asia/Singapore')::date, value_cents, waste_cents, restock_cents
     from stockkit.stock_value_series(
       (now() at time zone 'Asia/Singapore')::date - 1, (now() at time zone 'Asia/Singapore')::date
     ) $$,
  $$ values (false, 600::numeric, 0::numeric, 0::numeric), (true, 450::numeric, 0::numeric, 0::numeric) $$,
  'report totals follow sales: 10 buns and 0.5 sauce yesterday, 9 buns today');
select results_eq(
  $$ select name, quantity from stockkit.stock_list_as_at(
       (now() at time zone 'Asia/Singapore')::date - 1) order by name $$,
  $$ values ('Bun'::text, 10::numeric), ('Sauce'::text, 0.5::numeric) $$,
  'the stock list as at yesterday ignores sales made today');

select throws_ok(
  $$ select stockkit.record_stock_movement('20000000-0000-4000-8000-000000000331', -1, 'sale') $$,
  '22023', null, 'the vendor RPC rejects sale');
select throws_ok(
  $$ select stockkit.record_stock_movement('20000000-0000-4000-8000-000000000331', 1, 'sale_reversal') $$,
  '22023', null, 'and sale_reversal');

select throws_ok(
  $$ insert into stockkit.qkit_item_links(vendor_id,booth_id,menu_item_id,product_id,qty_per_sale)
     values (auth.uid(), gen_random_uuid(), 'x', '20000000-0000-4000-8000-000000000333', 1) $$,
  '23503', null, 'another vendor''s product cannot be linked');
select throws_ok(
  $$ update stockkit.qkit_item_links set product_id = '20000000-0000-4000-8000-000000000333'
     where menu_item_id = 'burger' and product_id = '20000000-0000-4000-8000-000000000331' $$,
  '23503', null, 'nor moved onto one');
select throws_ok(
  $$ insert into stockkit.qkit_item_links(vendor_id,booth_id,menu_item_id,product_id,qty_per_sale)
     values (pg_temp.b(), gen_random_uuid(), 'x', '20000000-0000-4000-8000-000000000333', 1) $$,
  '42501', null, 'a link cannot be written for another vendor');
select throws_ok(
  $$ update stockkit.qkit_sales_settings set enabled_at = now() - interval '1 year' $$,
  '42501', null, 'settings cannot be written directly');
select throws_ok(
  $$ update stockkit.qkit_sale_events set outcome = 'applied' $$,
  '42501', null, 'events cannot be written');
select throws_ok(
  $$ delete from stockkit.qkit_sale_shortfalls $$,
  '42501', null, 'shortfalls cannot be written');
select is((select count(*)::int from stockkit.qkit_item_links), 2, 'A reads its own links');

select set_config('request.jwt.claim.sub', pg_temp.b()::text, true);
select is((select count(*)::int from stockkit.qkit_item_links), 1, 'B reads only its own links');
select is(
  (select count(*)::int from stockkit.qkit_sales_settings where vendor_id <> pg_temp.b()),
  0, 'B cannot read other settings');
select is((select count(*)::int from stockkit.qkit_sale_events), 0, 'B cannot read A''s events');
select is((select count(*)::int from stockkit.qkit_sale_shortfalls), 0, 'B cannot read A''s shortfalls');
delete from stockkit.qkit_item_links where vendor_id = pg_temp.a();

select lives_ok($$ select stockkit.set_qkit_sales(true) $$, 'a vendor turns sales on');
select set_config('test.enabled_at',
  (select enabled_at::text from stockkit.qkit_sales_settings), true);
select ok(
  current_setting('test.enabled_at')::timestamptz >= now(), 'enabled_at is stamped by the server');
select stockkit.set_qkit_sales(true);
select is(
  (select enabled_at from stockkit.qkit_sales_settings),
  current_setting('test.enabled_at')::timestamptz, 'turning on twice keeps the stamp');
select stockkit.set_qkit_sales(false);
select stockkit.set_qkit_sales(true);
select ok(
  (select enabled_at from stockkit.qkit_sales_settings)
    > current_setting('test.enabled_at')::timestamptz,
  'turning on again restamps');
select is(stockkit.sync_my_qkit_sales(), 0, 'a vendor applies their own sales');
reset role;

select is(
  (select count(*)::int from stockkit.qkit_item_links where vendor_id = pg_temp.a()),
  2, 'B could not delete A''s links');

set local role anon;
select throws_ok($$ select * from stockkit.qkit_item_links $$, '42501', null, 'anon reads no links');
select throws_ok($$ select * from stockkit.qkit_sales_settings $$, '42501', null, 'anon reads no settings');
select throws_ok($$ select * from stockkit.qkit_sale_events $$, '42501', null, 'anon reads no events');
select throws_ok($$ select * from stockkit.qkit_sale_shortfalls $$, '42501', null, 'anon reads no shortfalls');
reset role;

select function_privs_are('stockkit', 'apply_qkit_sales', array['uuid', 'integer'],
  'authenticated', array[]::text[], 'vendors cannot apply for a vendor id');
select function_privs_are('stockkit', 'apply_qkit_sales', array['uuid', 'integer'],
  'anon', array[]::text[], 'nor can anon');
select function_privs_are('stockkit', 'apply_qkit_sales', array['uuid', 'integer'],
  'service_role', array['EXECUTE'], 'the service role can');
select function_privs_are('stockkit', 'apply_all_qkit_sales', array[]::text[],
  'authenticated', array[]::text[], 'vendors cannot call the scheduled procedure');
select function_privs_are('stockkit', 'apply_all_qkit_sales', array[]::text[],
  'anon', array[]::text[], 'nor can anon');
select function_privs_are('stockkit', 'apply_all_qkit_sales', array[]::text[],
  'service_role', array[]::text[], 'nor the service role');

-- Dynamic, because cron.job does not parse where pg_cron is missing.
create function pg_temp.scheduled() returns text language plpgsql as $$
declare
  v_job text;
begin
  execute $q$ select schedule || ' ' || command from cron.job
    where jobname = 'stockkit-apply-qkit-sales' $q$ into v_job;
  return v_job;
end;
$$;
select case
  when to_regclass('cron.job') is null then skip('pg_cron is not installed', 1)
  else is(pg_temp.scheduled(), '*/5 * * * * CALL stockkit.apply_all_qkit_sales()',
    'the job calls the procedure every five minutes')
end;
select function_privs_are('stockkit', 'sync_my_qkit_sales', array[]::text[],
  'authenticated', array['EXECUTE'], 'vendors can sync their own');
select function_privs_are('stockkit', 'sync_my_qkit_sales', array[]::text[],
  'anon', array[]::text[], 'anon cannot sync');
select function_privs_are('stockkit', 'set_qkit_sales', array['boolean'],
  'authenticated', array['EXECUTE'], 'vendors can switch sales');
select function_privs_are('stockkit', 'set_qkit_sales', array['boolean'],
  'anon', array[]::text[], 'anon cannot');

select pg_temp.event(18, 'completed', 12, 5, pg_temp.burgers(1));
set local role service_role;
select is(
  (select count(*)::int from stockkit.qkit_sales_settings
    where enabled and vendor_id = pg_temp.a()),
  1, 'the service role can list enabled vendors');
select is(stockkit.apply_qkit_sales(pg_temp.a()), 1, 'and apply each one');
reset role;
select is(pg_temp.stock(331), 8::numeric, 'the sale applied');

-- A transient error leaves the event for the next run.
create function pg_temp.serialization_failure() returns trigger language plpgsql as $$
begin
  raise exception 'try again' using errcode = '40001';
end;
$$;
create trigger qkit_test_transient before insert on stockkit.stock_movements
  for each row execute function pg_temp.serialization_failure();
select pg_temp.event(19, 'completed', 13, 4, pg_temp.burgers(1));
select is(pg_temp.run(), 0, 'a transient error processes nothing');
select is(pg_temp.outcome(19), null, 'and records nothing');
select is(pg_temp.stock(331), 8::numeric, 'and takes nothing');
drop trigger qkit_test_transient on stockkit.stock_movements;
select is(pg_temp.run(), 1, 'the next run picks the event up');
select is(pg_temp.stock(331), 7::numeric, 'and applies it');

-- A row that becomes visible late is older than events already processed.
select pg_temp.event(20, 'completed', 14, 45, pg_temp.burgers(1));
update merqo.kit_events set created_at = now() - interval '45 minutes'
  where id = pg_temp.evid(20);
select is(pg_temp.run(), 1, 'a late-visible event for another order is still found');
select is(pg_temp.outcome(20), 'applied', 'and applied');
select is(pg_temp.stock(331), 6::numeric, 'taking its stock');

-- Without the merqo table everything is a no-op.
drop table merqo.kit_events cascade;
select is(pg_temp.run(), 0, 'no event table, nothing to do');

select * from finish();
rollback;
