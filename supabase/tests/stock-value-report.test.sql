begin;
select no_plan();

-- A is Pro, B and C are Free. Every date is relative to today in Singapore.
insert into auth.users(id,instance_id,aud,role,email) values
('10000000-0000-4000-8000-000000000320','00000000-0000-0000-0000-000000000000','authenticated','authenticated','report-a@test.local'),
('10000000-0000-4000-8000-000000000321','00000000-0000-0000-0000-000000000000','authenticated','authenticated','report-b@test.local'),
('10000000-0000-4000-8000-000000000322','00000000-0000-0000-0000-000000000000','authenticated','authenticated','report-c@test.local');
insert into stockkit.vendors(id,name) values
('10000000-0000-4000-8000-000000000320','Report A'),
('10000000-0000-4000-8000-000000000321','Report B'),
('10000000-0000-4000-8000-000000000322','Report C');
insert into stockkit.vendor_entitlements(vendor_id,tier,issued_at) values
('10000000-0000-4000-8000-000000000320','paid',now());

select set_config('test.today', ((now() at time zone 'Asia/Singapore')::date)::text, true);
-- 00:00 Singapore time, ten days back and so on, is the base of every stamp.
select set_config('test.midnight', ((current_setting('test.today')::date)::timestamp at time zone 'Asia/Singapore')::text, true);

-- Rice has a full history. Old is archived and has no opening movement. Edge
-- moves either side of midnight and has no opening movement either.
insert into stockkit.products(id,vendor_id,name,unit,unit_cost_cents,on_hand,is_active,created_at) values
('20000000-0000-4000-8000-000000000320','10000000-0000-4000-8000-000000000320','Rice','kg',180,0,true,current_setting('test.midnight')::timestamptz - interval '10 days' + interval '9 hours'),
('20000000-0000-4000-8000-000000000321','10000000-0000-4000-8000-000000000320','Old','pack',25,0,false,current_setting('test.midnight')::timestamptz - interval '20 days' + interval '9 hours'),
('20000000-0000-4000-8000-000000000322','10000000-0000-4000-8000-000000000322','Edge','pcs',20,0,true,current_setting('test.midnight')::timestamptz - interval '15 days' + interval '9 hours');
update stockkit.products set on_hand=15 where id='20000000-0000-4000-8000-000000000320';
update stockkit.products set on_hand=4 where id='20000000-0000-4000-8000-000000000321';
update stockkit.products set on_hand=3 where id='20000000-0000-4000-8000-000000000322';

delete from stockkit.product_cost_changes where vendor_id in
('10000000-0000-4000-8000-000000000320','10000000-0000-4000-8000-000000000322');
insert into stockkit.product_cost_changes(vendor_id,product_id,unit_cost_cents,source,changed_at)
select p.vendor_id, p.id, c.cost, c.source, current_setting('test.midnight')::timestamptz + c.at
from (values
  ('20000000-0000-4000-8000-000000000320'::uuid,100,'created',interval '-10 days 9 hours'),
  ('20000000-0000-4000-8000-000000000320',150,'restock',interval '-6 days 9 hours'),
  ('20000000-0000-4000-8000-000000000320',180,'edit',interval '-1 day 9 hours'),
  ('20000000-0000-4000-8000-000000000321',25,'baseline',interval '-5 days 9 hours'),
  ('20000000-0000-4000-8000-000000000322',10,'created',interval '-15 days 9 hours'),
  ('20000000-0000-4000-8000-000000000322',20,'edit',interval '-7 days')
) as c(product, cost, source, at)
join stockkit.products p on p.id = c.product;

insert into stockkit.stock_movements(vendor_id,product_id,delta,reason,unit_cost_cents,created_at)
select p.vendor_id, p.id, m.delta, m.reason, m.cost, current_setting('test.midnight')::timestamptz + m.at
from (values
  ('20000000-0000-4000-8000-000000000320'::uuid,10,'initial',100,interval '-10 days 9 hours'),
  ('20000000-0000-4000-8000-000000000320',10,'restock',200,interval '-6 days 9 hours'),
  ('20000000-0000-4000-8000-000000000320',-5,'waste',150,interval '-3 days 9 hours'),
  ('20000000-0000-4000-8000-000000000322',1,'restock',null,interval '-7 days -1 minute'),
  ('20000000-0000-4000-8000-000000000322',2,'restock',25,interval '-7 days')
) as m(product, delta, reason, cost, at)
join stockkit.products p on p.id = m.product;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000320","role":"authenticated"}',true);

select ok(stockkit.my_plan_is_paid(), 'a paid vendor is paid');

select results_eq(
  $$select current_setting('test.today')::date - day, value_cents, estimated
    from stockkit.stock_value_series(current_setting('test.today')::date - 11, current_setting('test.today')::date)
    where day in (select current_setting('test.today')::date - n from unnest(array[11,10,7,6,5,3,1,0]) n)
    order by day$$,
  $$values (11, 100::numeric, true), (10, 1100::numeric, true), (7, 1100::numeric, true),
           (6, 3100::numeric, true), (5, 3100::numeric, false), (3, 2350::numeric, false),
           (1, 2800::numeric, false), (0, 2800::numeric, false)$$,
  'the replay follows restock, waste, cost edits and a product without movements');

select ok(
  (select bool_and(includes_archived) from stockkit.stock_value_series(
    current_setting('test.today')::date - 11, current_setting('test.today')::date)),
  'archived stock is counted and reported');

select is(
  (select value_cents from stockkit.stock_value_series(
    current_setting('test.today')::date, current_setting('test.today')::date)),
  (select round(sum(on_hand * unit_cost_cents)) from stockkit.products),
  'today equals the live balance at current cost, archived included');

select results_eq(
  $$select sum(waste_cents), bool_or(waste_estimated), sum(restock_cents), bool_or(restock_estimated)
    from stockkit.stock_value_series(current_setting('test.today')::date - 29, current_setting('test.today')::date)$$,
  $$values (750::numeric, false, 2000::numeric, false)$$,
  'waste and restock use the cost stored on the movement');

select results_eq(
  $$select name, quantity, unit_cost_cents, value_cents, estimated
    from stockkit.stock_list_as_at(current_setting('test.today')::date - 4)$$,
  $$values ('Old', 4::numeric, 25, 100::numeric, false), ('Rice', 20::numeric, 150, 3000::numeric, false)$$,
  'the stock list rebuilds quantity and cost as at a past day');
select results_eq(
  $$select name, quantity, value_cents, estimated
    from stockkit.stock_list_as_at(current_setting('test.today')::date - 12)$$,
  $$values ('Old', 4::numeric, 100::numeric, true)$$,
  'a product not yet created is left out, and an unrecorded cost is estimated');

select lives_ok(
  $$select * from stockkit.stock_value_series(current_setting('test.today')::date - 399, current_setting('test.today')::date)$$,
  'Pro can read 400 days');
select throws_ok(
  $$select * from stockkit.stock_value_series(current_setting('test.today')::date - 400, current_setting('test.today')::date)$$,
  '22023', null, 'the range is capped at 400 days');
select throws_ok(
  $$select * from stockkit.stock_value_series(current_setting('test.today')::date, current_setting('test.today')::date + 1)$$,
  '22023', null, 'a future day is refused');
select throws_ok(
  $$select * from stockkit.stock_list_as_at(current_setting('test.today')::date + 1)$$,
  '22023', null, 'a future stock list is refused');

-- Free vendor C: Singapore day edges, and the plan limits on direct calls.
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000322","role":"authenticated"}',true);
select results_eq(
  $$select value_cents, restock_cents, restock_estimated from stockkit.stock_value_series(
    current_setting('test.today')::date - 9, current_setting('test.today')::date - 7)$$,
  $$values (0::numeric, 0::numeric, false), (10::numeric, 10::numeric, true), (60::numeric, 50::numeric, false)$$,
  'a minute before and at Singapore midnight fall on different days, for stock and cost');
select ok(not stockkit.my_plan_is_paid(), 'a vendor without an entitlement is not paid');
select lives_ok(
  $$select * from stockkit.stock_value_series(current_setting('test.today')::date - 29, current_setting('test.today')::date)$$,
  'Free can read the last 30 days');
select throws_ok(
  $$select * from stockkit.stock_value_series(current_setting('test.today')::date - 30, current_setting('test.today')::date)$$,
  '42501', null, 'Free is refused a longer range');
select throws_ok(
  $$select * from stockkit.stock_value_series(current_setting('test.today')::date - 90, current_setting('test.today')::date - 80)$$,
  '42501', null, 'Free is refused an older short range');
select throws_ok(
  $$select * from stockkit.stock_list_as_at(current_setting('test.today')::date)$$,
  '42501', null, 'Free is refused the stock list');

-- RLS isolation, through the real write path.
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000321","role":"authenticated"}',true);
select is(
  (select value_cents from stockkit.stock_value_series(
    current_setting('test.today')::date, current_setting('test.today')::date)),
  0::numeric, 'a vendor sees no one else''s stock');
insert into stockkit.products(id,vendor_id,name,unit_cost_cents,on_hand) values
('20000000-0000-4000-8000-000000000323','10000000-0000-4000-8000-000000000321','Flour',300,2);
select lives_ok(
  $$select stockkit.record_stock_movement('20000000-0000-4000-8000-000000000323', -1, 'waste')$$,
  'a waste is recorded');
select results_eq(
  $$select value_cents, waste_cents, estimated from stockkit.stock_value_series(
    current_setting('test.today')::date, current_setting('test.today')::date)$$,
  $$values (300::numeric, 300::numeric, false)$$, 'the report follows a recorded movement');

-- Rounding, on vendor D: two half cents make one cent for the day, not two.
reset role;
insert into auth.users(id,instance_id,aud,role,email) values
('10000000-0000-4000-8000-000000000323','00000000-0000-0000-0000-000000000000','authenticated','authenticated','report-d@test.local');
insert into stockkit.vendors(id,name) values
('10000000-0000-4000-8000-000000000323','Report D');
insert into stockkit.products(id,vendor_id,name,unit_cost_cents,on_hand) values
('20000000-0000-4000-8000-000000000324','10000000-0000-4000-8000-000000000323','Salt',1,0.5),
('20000000-0000-4000-8000-000000000325','10000000-0000-4000-8000-000000000323','Sugar',1,0.5);
insert into stockkit.stock_movements(vendor_id,product_id,delta,reason,unit_cost_cents) values
('10000000-0000-4000-8000-000000000323','20000000-0000-4000-8000-000000000324',-0.5,'waste',null);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000323","role":"authenticated"}',true);
select results_eq(
  $$select value_cents, waste_cents, waste_estimated from stockkit.stock_value_series(
    current_setting('test.today')::date, current_setting('test.today')::date)$$,
  $$values (1::numeric, 0.5::numeric, true)$$,
  'a day is rounded once, and a waste without a stored cost is unrounded and estimated');

-- A lapsed subscription is Free.
reset role;
update stockkit.vendor_entitlements set valid_until = now() - interval '1 day'
  where vendor_id='10000000-0000-4000-8000-000000000320';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000320","role":"authenticated"}',true);
select throws_ok(
  $$select * from stockkit.stock_list_as_at(current_setting('test.today')::date)$$,
  '42501', null, 'a lapsed plan loses the stock list');

set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select throws_ok(
  $$select * from stockkit.stock_value_series(current_setting('test.today')::date, current_setting('test.today')::date)$$,
  '42501', null, 'anon cannot call the series');
select throws_ok(
  $$select * from stockkit.stock_list_as_at(current_setting('test.today')::date)$$,
  '42501', null, 'anon cannot call the stock list');
select throws_ok(
  $$select stockkit.my_plan_is_paid()$$, '42501', null, 'anon cannot ask about a plan');

reset role;
select * from finish();
rollback;
