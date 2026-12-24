begin;
select no_plan();

insert into auth.users(id,instance_id,aud,role,email) values
('10000000-0000-4000-8000-000000000030','00000000-0000-0000-0000-000000000000','authenticated','authenticated','cost-history-a@test.local'),
('10000000-0000-4000-8000-000000000031','00000000-0000-0000-0000-000000000000','authenticated','authenticated','cost-history-b@test.local');
insert into stockkit.vendors(id,name) values
('10000000-0000-4000-8000-000000000030','Cost A'),
('10000000-0000-4000-8000-000000000031','Cost B');
insert into stockkit.products(id,vendor_id,name,unit_cost_cents,on_hand) values
('20000000-0000-4000-8000-000000000031','10000000-0000-4000-8000-000000000031','Other vendor',900,1);

-- A movement written before costs were stored keeps its NULL.
insert into stockkit.stock_movements(vendor_id,product_id,delta,reason) values
('10000000-0000-4000-8000-000000000031','20000000-0000-4000-8000-000000000031',1,'adjustment');

-- Run the migration's own backfill against a product that has no history yet.
delete from stockkit.product_cost_changes
  where product_id='20000000-0000-4000-8000-000000000031';
do $$
begin
  execute (
    select s from supabase_migrations.schema_migrations m, unnest(m.statements) s
    where m.version = '0030' and s like '%FROM stockkit.products p%'
  );
end;
$$;
select results_eq(
  $$select unit_cost_cents, source from stockkit.product_cost_changes
    where product_id='20000000-0000-4000-8000-000000000031'$$,
  $$values (900, 'baseline')$$, 'the backfill records the current cost as the baseline');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000030","role":"authenticated"}',true);

insert into stockkit.products(id,vendor_id,name,unit_cost_cents,on_hand) values
('20000000-0000-4000-8000-000000000030','10000000-0000-4000-8000-000000000030','Rice',100,10),
('20000000-0000-4000-8000-000000000032','10000000-0000-4000-8000-000000000030','Empty',250,0);

select results_eq(
  $$select unit_cost_cents, source from stockkit.product_cost_changes
    where product_id='20000000-0000-4000-8000-000000000030'$$,
  $$values (100, 'created')$$, 'a new product logs its cost as created');
select results_eq(
  $$select unit_cost_cents from stockkit.stock_movements
    where product_id='20000000-0000-4000-8000-000000000030' and reason='initial'$$,
  $$values (100)$$, 'the opening movement stores the product cost');

update stockkit.products set unit_cost_cents=120 where id='20000000-0000-4000-8000-000000000030';
update stockkit.products set unit_cost_cents=120, name='Jasmine rice'
  where id='20000000-0000-4000-8000-000000000030';
select results_eq(
  $$select unit_cost_cents, source from stockkit.product_cost_changes
    where product_id='20000000-0000-4000-8000-000000000030' order by changed_at$$,
  $$values (100, 'created'), (120, 'edit')$$, 'only a changed cost is logged, as an edit');

-- 10 at 120 plus 10 at 200 averages 160.
select results_eq(
  $$select on_hand, unit_cost_cents from stockkit.record_stock_movement(
    '20000000-0000-4000-8000-000000000030', 10, 'restock', null, 200)$$,
  $$values (20::numeric, 160)$$, 'a priced restock updates quantity and average cost together');
select results_eq(
  $$select unit_cost_cents, source from stockkit.product_cost_changes
    where product_id='20000000-0000-4000-8000-000000000030' order by changed_at desc limit 1$$,
  $$values (160, 'restock')$$, 'an average from a restock is logged as restock');
select results_eq(
  $$select unit_cost_cents from stockkit.stock_movements
    where product_id='20000000-0000-4000-8000-000000000030' and reason='restock'$$,
  $$values (200)$$, 'a priced restock stores the price paid');

update stockkit.products set unit_cost_cents=170 where id='20000000-0000-4000-8000-000000000030';
select results_eq(
  $$select source from stockkit.product_cost_changes
    where product_id='20000000-0000-4000-8000-000000000030' order by changed_at desc limit 1$$,
  $$values ('edit')$$, 'an edit after a restock in the same transaction is still an edit');

select results_eq(
  $$select unit_cost_cents from stockkit.record_stock_movement(
    '20000000-0000-4000-8000-000000000030', 5, 'restock')$$,
  $$values (170)$$, 'a restock without a price keeps the cost');
select results_eq(
  $$select unit_cost_cents from stockkit.record_stock_movement(
    '20000000-0000-4000-8000-000000000030', 5, 'restock', null, 170)$$,
  $$values (170)$$, 'a restock at the current cost keeps the cost');
select results_eq(
  $$select unit_cost_cents from stockkit.record_stock_movement(
    '20000000-0000-4000-8000-000000000030', -2, 'waste', null, 999)$$,
  $$values (170)$$, 'waste never changes the cost');
select results_eq(
  $$select unit_cost_cents from stockkit.record_stock_movement(
    '20000000-0000-4000-8000-000000000030', 3, 'adjustment', null, 999)$$,
  $$values (170)$$, 'an adjustment never changes the cost');
select results_eq(
  $$select reason, unit_cost_cents from stockkit.stock_movements
    where product_id='20000000-0000-4000-8000-000000000030' and reason in ('waste','adjustment')
    order by reason$$,
  $$values ('adjustment', 170), ('waste', 170)$$,
  'waste and adjustment store the product cost, not a passed price');
select is(
  (select count(*)::int from stockkit.stock_movements
    where product_id='20000000-0000-4000-8000-000000000030' and unit_cost_cents is null),
  0, 'every new movement stores a cost');
select is(
  (select count(*)::int from stockkit.product_cost_changes
    where product_id='20000000-0000-4000-8000-000000000030'),
  4, 'movements that leave the cost alone log nothing');

-- Zero on hand: the price becomes the cost, including free goods.
select results_eq(
  $$select unit_cost_cents from stockkit.record_stock_movement(
    '20000000-0000-4000-8000-000000000032', 4, 'restock', null, 75)$$,
  $$values (75)$$, 'with nothing on hand the new cost is the price');
select results_eq(
  $$select unit_cost_cents from stockkit.record_stock_movement(
    '20000000-0000-4000-8000-000000000032', 4, 'restock', null, 0)$$,
  $$values (38)$$, 'a zero price is real and 37.5 rounds up');

-- The same table of cases as the form preview in src/lib/stock-cost.test.ts.
create temp table cases(id uuid, on_hand numeric, cost int, qty numeric, price int, expected int);
insert into cases values
  (gen_random_uuid(), 1, 100, 1, 101, 101),
  (gen_random_uuid(), 1, 101, 1, 100, 101),
  (gen_random_uuid(), 0.5, 3, 0.5, 4, 4),
  (gen_random_uuid(), 1.5, 101, 1.5, 100, 101),
  (gen_random_uuid(), 0.3, 100, 0.1, 102, 101),
  (gen_random_uuid(), 2.25, 10, 0.75, 12, 11),
  (gen_random_uuid(), 0.1, 1, 0.2, 2, 2),
  (gen_random_uuid(), 3, 100, 1, 101, 100),
  (gen_random_uuid(), 1.0000001, 100, 0.9999999, 101, 100),
  (gen_random_uuid(), 0, 500, 2.5, 333, 333),
  (gen_random_uuid(), 10, 1000000, 10, 999999, 1000000),
  (gen_random_uuid(), 7, 40, 3, 0, 28);
insert into stockkit.products(id,vendor_id,name,unit_cost_cents,on_hand)
  select id, '10000000-0000-4000-8000-000000000030', 'case', cost, on_hand from cases;
select is(
  (select p.unit_cost_cents from stockkit.record_stock_movement(c.id, c.qty, 'restock', null, c.price) p),
  c.expected,
  format('average of %s at %s plus %s at %s', c.on_hand, c.cost, c.qty, c.price))
from cases c;

-- Isolation and immutability.
select is(
  (select count(*)::int from stockkit.product_cost_changes
    where vendor_id='10000000-0000-4000-8000-000000000031'),
  0, 'a vendor cannot read another vendor history');
select ok(
  (select count(*) from stockkit.product_cost_changes) > 0,
  'a vendor reads their own history');
select throws_ok(
  $$insert into stockkit.product_cost_changes(vendor_id,product_id,unit_cost_cents,source)
    values('10000000-0000-4000-8000-000000000030','20000000-0000-4000-8000-000000000030',1,'edit')$$,
  '42501', null, 'owner cannot insert history');
select throws_ok($$update stockkit.product_cost_changes set unit_cost_cents=1$$,
  '42501', null, 'owner cannot rewrite history');
select throws_ok($$delete from stockkit.product_cost_changes$$,
  '42501', null, 'owner cannot delete history');

insert into stockkit.products(id,vendor_id,name) values
('20000000-0000-4000-8000-000000000033','10000000-0000-4000-8000-000000000030','Never stocked');
select lives_ok($$delete from stockkit.products where id='20000000-0000-4000-8000-000000000033'$$,
  'a product without movements can still be deleted');
reset role;
select is(
  (select count(*)::int from stockkit.product_cost_changes
    where product_id='20000000-0000-4000-8000-000000000033'),
  0, 'its history goes with it');

set local role anon;
select throws_ok($$select count(*) from stockkit.product_cost_changes$$,
  '42501', null, 'anonymous callers cannot read history');
reset role;

set local role service_role;
select lives_ok($$select count(*) from stockkit.product_cost_changes$$, 'service role can read history');
select throws_ok(
  $$insert into stockkit.product_cost_changes(vendor_id,product_id,unit_cost_cents,source)
    values('10000000-0000-4000-8000-000000000030','20000000-0000-4000-8000-000000000030',1,'edit')$$,
  '42501', null, 'service role cannot insert history');
select throws_ok($$update stockkit.product_cost_changes set unit_cost_cents=1$$,
  '42501', null, 'service role cannot rewrite history');
select throws_ok($$delete from stockkit.product_cost_changes$$,
  '42501', null, 'service role cannot delete history');
select throws_ok($$truncate stockkit.product_cost_changes$$,
  '42501', null, 'service role cannot truncate history');
reset role;

select is(
  (select count(*)::int from stockkit.stock_movements
    where product_id='20000000-0000-4000-8000-000000000031' and unit_cost_cents is null),
  1, 'a legacy null-cost movement is left alone');
select ok(not has_function_privilege('authenticated', 'stockkit.record_product_cost_change()', 'EXECUTE'),
  'the trigger function is not callable');

select * from finish();
rollback;
