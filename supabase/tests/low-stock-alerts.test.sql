begin;
select no_plan();

insert into auth.users(id,instance_id,aud,role,email) values
('10000000-0000-4000-8000-000000000310','00000000-0000-0000-0000-000000000000','authenticated','authenticated','alerts-a@test.local'),
('10000000-0000-4000-8000-000000000311','00000000-0000-0000-0000-000000000000','authenticated','authenticated','alerts-b@test.local');
insert into stockkit.vendors(id,name) values
('10000000-0000-4000-8000-000000000310','Alerts A'),
('10000000-0000-4000-8000-000000000311','Alerts B');
insert into stockkit.products(id,vendor_id,name,on_hand,low_stock_threshold) values
('20000000-0000-4000-8000-000000000311','10000000-0000-4000-8000-000000000310','Rice',10,5),
('20000000-0000-4000-8000-000000000312','10000000-0000-4000-8000-000000000310','Sugar',3,5),
('20000000-0000-4000-8000-000000000313','10000000-0000-4000-8000-000000000310','Salt',0,5),
('20000000-0000-4000-8000-000000000314','10000000-0000-4000-8000-000000000311','Other',10,5);

-- Test helpers read and age rows as the table owner, whatever role is active.
create function pg_temp.rows_of(p uuid) returns text language sql security definer as $$
  select coalesce(string_agg(level || ':' || status, ',' order by created_at), '')
  from stockkit.stock_alerts where product_id = p;
$$;
create function pg_temp.set_stock(p uuid, qty numeric) returns void language sql security definer as $$
  update stockkit.products set on_hand = qty where id = p;
$$;
create function pg_temp.alert_id(p uuid, s text) returns uuid language sql security definer as $$
  select id from stockkit.stock_alerts where product_id = p and status = s
  order by created_at desc limit 1;
$$;
create function pg_temp.age(column_name text, by_interval interval) returns void
language plpgsql security definer as $$
begin
  execute format('update stockkit.stock_alerts set %1$I = %1$I - $1 where %1$I is not null', column_name)
    using by_interval;
end;
$$;
create function pg_temp.claimed(p_vendor uuid default null) returns integer language sql as $$
  select coalesce(sum(jsonb_array_length(items)), 0)::int
  from stockkit.claim_stock_alerts(50, p_vendor);
$$;

-- Off by default.
select pg_temp.set_stock('20000000-0000-4000-8000-000000000311', 2);
select is((select count(*)::int from stockkit.stock_alerts), 0, 'nothing is written while alerts are off');
select pg_temp.set_stock('20000000-0000-4000-8000-000000000311', 10);

-- First summary.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000310","role":"authenticated"}',true);
select lives_ok($$select stockkit.set_stock_alerts(true)$$, 'a vendor turns alerts on');
select results_eq(
  $$select p.name, a.level, a.status from stockkit.stock_alerts a
    join stockkit.products p on p.id = a.product_id order by p.name$$,
  $$values ('Salt','out','pending'), ('Sugar','low','pending')$$,
  'turning on summarises what is already low or out');
select lives_ok($$select stockkit.set_stock_alerts(true)$$, 'turning on again is allowed');
select is((select count(*)::int from stockkit.stock_alerts), 2, 'and writes no second summary');

insert into stockkit.products(id,vendor_id,name,on_hand,low_stock_threshold) values
('20000000-0000-4000-8000-000000000315','10000000-0000-4000-8000-000000000310','New and empty',0,5);
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000315'), '', 'no alert on insert');

-- Transitions.
select stockkit.record_stock_movement('20000000-0000-4000-8000-000000000311', -6, 'waste');
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000311'), 'low:pending', 'ok to low alerts');
select stockkit.record_stock_movement('20000000-0000-4000-8000-000000000311', -1, 'waste');
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000311'), 'low:pending', 'staying low adds nothing');
select stockkit.record_stock_movement('20000000-0000-4000-8000-000000000311', -3, 'waste');
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000311'), 'out:pending', 'low to out updates the pending row');
select stockkit.record_stock_movement('20000000-0000-4000-8000-000000000311', 2, 'restock');
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000311'), 'low:pending', 'a partial recovery lowers the pending level');
select stockkit.record_stock_movement('20000000-0000-4000-8000-000000000311', 20, 'restock');
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000311'), 'low:skipped', 'recovery skips the pending row');
select stockkit.record_stock_movement('20000000-0000-4000-8000-000000000311', -22, 'waste');
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000311'), 'low:skipped,out:pending', 'ok to out alerts after re-arming');

update stockkit.products set low_stock_threshold = 0 where id = '20000000-0000-4000-8000-000000000312';
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000312'), 'low:skipped', 'a lower threshold is a recovery');
update stockkit.products set low_stock_threshold = 5 where id = '20000000-0000-4000-8000-000000000312';
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000312'), 'low:skipped,low:pending', 'a higher threshold alerts');

-- Archive, mute and switch-off.
update stockkit.products set is_active = false where id = '20000000-0000-4000-8000-000000000312';
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000312'), 'low:skipped,low:skipped', 'archiving skips');
update stockkit.products set is_active = true where id = '20000000-0000-4000-8000-000000000312';
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000312'), 'low:skipped,low:skipped', 'reactivating is silent');
select lives_ok(
  $$update stockkit.products set alerts_muted = true where id = '20000000-0000-4000-8000-000000000313'$$,
  'a vendor can mute their product');
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000313'), 'out:skipped', 'muting skips');
update stockkit.products set alerts_muted = false where id = '20000000-0000-4000-8000-000000000313';
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000313'), 'out:skipped', 'unmuting is silent');
select stockkit.set_stock_alerts(false);
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000311'), 'low:skipped,out:skipped', 'switching off skips');

-- RLS and grants.
select stockkit.set_stock_alerts(true);
select throws_ok(
  $$insert into stockkit.stock_alerts(vendor_id,product_id,level)
    values('10000000-0000-4000-8000-000000000310','20000000-0000-4000-8000-000000000311','low')$$,
  '42501', null, 'owner cannot insert alerts');
select throws_ok($$update stockkit.stock_alerts set status='sent'$$, '42501', null, 'owner cannot update alerts');
select throws_ok($$delete from stockkit.stock_alerts$$, '42501', null, 'owner cannot delete alerts');
select throws_ok($$update stockkit.vendor_alert_settings set telegram_enabled=false$$,
  '42501', null, 'owner cannot flip the switch directly');
select throws_ok($$select * from stockkit.claim_stock_alerts(1)$$, '42501', null, 'owner cannot claim');
select throws_ok($$select stockkit.finish_stock_alert(gen_random_uuid(),'sent')$$, '42501', null, 'owner cannot finish');

select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000311","role":"authenticated"}',true);
select is((select count(*)::int from stockkit.stock_alerts), 0, 'another vendor reads no alerts');
select is((select count(*)::int from stockkit.vendor_alert_settings), 0, 'another vendor reads no settings');
reset role;

set local role anon;
select throws_ok($$select count(*) from stockkit.stock_alerts$$, '42501', null, 'anon cannot read alerts');
select throws_ok($$select count(*) from stockkit.vendor_alert_settings$$, '42501', null, 'anon cannot read settings');
select throws_ok($$select stockkit.set_stock_alerts(true)$$, '42501', null, 'anon cannot set the switch');
select throws_ok($$select * from stockkit.claim_stock_alerts(1)$$, '42501', null, 'anon cannot claim');
reset role;

select ok(not has_function_privilege('authenticated', 'stockkit.queue_stock_alert()', 'EXECUTE'),
  'the trigger function is not callable');
select ok(not has_function_privilege('service_role', 'stockkit.set_stock_alerts(boolean)', 'EXECUTE'),
  'only a signed-in vendor sets the switch');

-- Claim, retry and cooldown, as the sender.
delete from stockkit.stock_alerts;
select pg_temp.set_stock('20000000-0000-4000-8000-000000000311', 10);
select pg_temp.set_stock('20000000-0000-4000-8000-000000000312', 10);
select pg_temp.set_stock('20000000-0000-4000-8000-000000000313', 10);
select pg_temp.set_stock('20000000-0000-4000-8000-000000000311', 2);

set local role service_role;
select throws_ok($$update stockkit.stock_alerts set status='sent'$$, '42501', null,
  'service role writes only through the functions');
select is(pg_temp.claimed('10000000-0000-4000-8000-000000000311'), 0, 'the vendor filter excludes other vendors');
select results_eq(
  $$select vendor, items->0->>'name', items->0->>'level' from stockkit.claim_stock_alerts(50)$$,
  $$values ('10000000-0000-4000-8000-000000000310'::uuid, 'Rice', 'low')$$,
  'a claim groups by vendor with names and levels');
select is(pg_temp.claimed(), 0, 'a claimed row cannot be claimed again');
select pg_temp.age('claimed_at', '11 minutes');
select is(pg_temp.claimed(), 1, 'a claim older than 10 minutes is taken over');

-- Retryable failure returns to pending until the fifth attempt (two used).
select stockkit.finish_stock_alert(
  pg_temp.alert_id('20000000-0000-4000-8000-000000000311','sending'), 'pending', 'network');
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000311'), 'low:pending', 'retry returns to pending');
select is(pg_temp.claimed(), 0, 'a retry waits 5 minutes');
select pg_temp.age('claimed_at', '6 minutes');
do $$
begin
  for i in 3..5 loop
    perform * from stockkit.claim_stock_alerts(50);
    perform stockkit.finish_stock_alert(
      pg_temp.alert_id('20000000-0000-4000-8000-000000000311','sending'), 'pending', 'network');
    perform pg_temp.age('claimed_at', '6 minutes');
  end loop;
end;
$$;
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000311'), 'low:failed', 'five attempts then failed');

select pg_temp.set_stock('20000000-0000-4000-8000-000000000312', 2);
select is(pg_temp.claimed(), 1, 'the low alert is claimed');
select stockkit.finish_stock_alert(
  pg_temp.alert_id('20000000-0000-4000-8000-000000000312','sending'), 'pending', 'network');
select pg_temp.set_stock('20000000-0000-4000-8000-000000000312', 0);
select is(pg_temp.claimed(), 1, 'a worse level does not wait for the retry delay');
select stockkit.finish_stock_alert(pg_temp.alert_id('20000000-0000-4000-8000-000000000312','sending'), 'sent');

-- A retry collides with a newer pending row.
select pg_temp.set_stock('20000000-0000-4000-8000-000000000313', 2);
select is(pg_temp.claimed(), 1, 'Salt low is claimed');
select pg_temp.set_stock('20000000-0000-4000-8000-000000000313', 0);
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000313'), 'low:sending,out:pending',
  'a worse level while sending gets its own row');
select stockkit.finish_stock_alert(
  pg_temp.alert_id('20000000-0000-4000-8000-000000000313','sending'), 'pending', 'network');
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000313'), 'low:skipped,out:pending',
  'the older row is skipped on collision');
select is(pg_temp.claimed(), 1, 'the newer level is claimed');
select stockkit.finish_stock_alert(pg_temp.alert_id('20000000-0000-4000-8000-000000000313','sending'), 'sent');

-- Cooldown: only ok to low and ok to out repeats are held.
select pg_temp.set_stock('20000000-0000-4000-8000-000000000313', 2);
select pg_temp.set_stock('20000000-0000-4000-8000-000000000313', 0);
select is(pg_temp.claimed(), 1, 'low to out goes through although an out alert was just sent');
select stockkit.finish_stock_alert(pg_temp.alert_id('20000000-0000-4000-8000-000000000313','sending'), 'sent');
select pg_temp.set_stock('20000000-0000-4000-8000-000000000313', 10);
select pg_temp.set_stock('20000000-0000-4000-8000-000000000313', 0);
select results_eq(
  $$select items from stockkit.claim_stock_alerts(50)$$, $$values ('[]'::jsonb)$$,
  'ok to out is held for 12 hours, and the vendor comes back with no items');
select pg_temp.set_stock('20000000-0000-4000-8000-000000000313', 10);
select pg_temp.set_stock('20000000-0000-4000-8000-000000000313', 2);
select is(pg_temp.claimed(), 1, 'a different level is not held');
select stockkit.finish_stock_alert(pg_temp.alert_id('20000000-0000-4000-8000-000000000313','sending'), 'sent');
select pg_temp.set_stock('20000000-0000-4000-8000-000000000313', 10);
select pg_temp.set_stock('20000000-0000-4000-8000-000000000313', 2);
select is(pg_temp.claimed(), 0, 'ok to low is held for 12 hours');
select pg_temp.age('sent_at', '13 hours');
select pg_temp.set_stock('20000000-0000-4000-8000-000000000313', 10);
select pg_temp.set_stock('20000000-0000-4000-8000-000000000313', 2);
select is(pg_temp.claimed(), 1, 'after 12 hours it alerts again');

-- A row returned for retry after the product recovered is never sent.
reset role;
select pg_temp.set_stock('20000000-0000-4000-8000-000000000313', 10);
set local role service_role;
select stockkit.finish_stock_alert(
  pg_temp.alert_id('20000000-0000-4000-8000-000000000313','sending'), 'pending', 'network');
select pg_temp.age('claimed_at', '6 minutes');
select ok(pg_temp.rows_of('20000000-0000-4000-8000-000000000313') like '%,low:skipped',
  'a failed send for a recovered product is skipped, not retried');
select is(pg_temp.claimed(), 0, 'a recovered product is not sent');
reset role;

-- Two abandoned rows for one product are sent once.
delete from stockkit.stock_alerts;
insert into stockkit.stock_alerts(vendor_id,product_id,level,status,claimed_at,created_at) values
('10000000-0000-4000-8000-000000000310','20000000-0000-4000-8000-000000000311','low','sending',
  now() - interval '1 hour', now() - interval '2 hours'),
('10000000-0000-4000-8000-000000000310','20000000-0000-4000-8000-000000000311','out','sending',
  now() - interval '1 hour', now() - interval '1 hour');
set local role service_role;
select is(pg_temp.claimed(), 1, 'the product is listed once');
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000311'), 'low:skipped,low:sending',
  'the newest row is kept, at the current level');
reset role;

-- An abandoned row is not sent once the product has recovered.
delete from stockkit.stock_alerts;
select pg_temp.set_stock('20000000-0000-4000-8000-000000000311', 10);
insert into stockkit.stock_alerts(vendor_id,product_id,level,status,claimed_at) values
('10000000-0000-4000-8000-000000000310','20000000-0000-4000-8000-000000000311','low','sending',
  now() - interval '1 hour');
set local role service_role;
select is(pg_temp.claimed(), 0, 'an abandoned row of a recovered product is not claimed');
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000311'), 'low:skipped', 'and is skipped');
reset role;

-- Dropping again while the first message is on its way.
delete from stockkit.stock_alerts;
select pg_temp.set_stock('20000000-0000-4000-8000-000000000311', 2);
set local role service_role;
select is(pg_temp.claimed(), 1, 'the first low alert is claimed');
reset role;
select pg_temp.set_stock('20000000-0000-4000-8000-000000000311', 10);
select pg_temp.set_stock('20000000-0000-4000-8000-000000000311', 2);
set local role service_role;
select is(pg_temp.claimed(), 0, 'the same level is not claimed while the first row is sending');
select is(pg_temp.rows_of('20000000-0000-4000-8000-000000000311'), 'low:sending,low:pending',
  'the second row waits');
reset role;

-- A worse level reuses the pending row as a new alert.
delete from stockkit.stock_alerts;
select pg_temp.set_stock('20000000-0000-4000-8000-000000000311', 10);
select pg_temp.set_stock('20000000-0000-4000-8000-000000000311', 2);
update stockkit.stock_alerts set attempts = 4, claimed_at = now();
select pg_temp.set_stock('20000000-0000-4000-8000-000000000311', 0);
select results_eq(
  $$select level, status, attempts, claimed_at is null from stockkit.stock_alerts$$,
  $$values ('out', 'pending', 0, true)$$,
  'a worse level resets the attempts and the retry delay');

-- The first summary leaves out muted and archived products.
select set_config('request.jwt.claims','{"sub":"10000000-0000-4000-8000-000000000310","role":"authenticated"}',true);
select stockkit.set_stock_alerts(false);
delete from stockkit.stock_alerts;
select pg_temp.set_stock('20000000-0000-4000-8000-000000000311', 2);
select pg_temp.set_stock('20000000-0000-4000-8000-000000000312', 2);
select pg_temp.set_stock('20000000-0000-4000-8000-000000000313', 2);
update stockkit.products set alerts_muted = true where id = '20000000-0000-4000-8000-000000000312';
update stockkit.products set is_active = false where id = '20000000-0000-4000-8000-000000000313';
set local role authenticated;
select stockkit.set_stock_alerts(true);
select results_eq(
  $$select p.name, a.level from stockkit.stock_alerts a
    join stockkit.products p on p.id = a.product_id order by p.name$$,
  $$values ('New and empty','out'), ('Rice','low')$$,
  'the summary leaves out muted and archived products');
reset role;

select * from finish();
rollback;
