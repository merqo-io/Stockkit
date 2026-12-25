-- Policy and grant assertions the topic suites leave out: the admin tables,
-- cross-vendor entitlement and vendor-row access, product deletes, the
-- write-only feedback table, and the vendor-avatars storage policies.
-- Runs in one rolled-back transaction with inline fixtures.
begin;
select no_plan();

insert into auth.users (id, instance_id, aud, role, email) values
('30000000-0000-4000-8000-00000000000a','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gap-a@test.local'),
('30000000-0000-4000-8000-00000000000b','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gap-b@test.local'),
('30000000-0000-4000-8000-00000000000c','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gap-admin@test.local'),
('30000000-0000-4000-8000-00000000000d','00000000-0000-0000-0000-000000000000','authenticated','authenticated','gap-unregistered@test.local');
insert into stockkit.vendors (id, name) values
('30000000-0000-4000-8000-00000000000a','Gap A'),
('30000000-0000-4000-8000-00000000000b','Gap B');
insert into stockkit.products (id, vendor_id, name) values
('31000000-0000-4000-8000-00000000000a','30000000-0000-4000-8000-00000000000a','A spare'),
('31000000-0000-4000-8000-00000000000b','30000000-0000-4000-8000-00000000000b','B spare');
insert into stockkit.vendor_entitlements (vendor_id, tier, issued_at) values
('30000000-0000-4000-8000-00000000000a','paid',now()),
('30000000-0000-4000-8000-00000000000b','paid',now());
insert into stockkit.admins (user_id) values ('30000000-0000-4000-8000-00000000000c');
insert into stockkit.admin_audit (admin_id, action) values
('30000000-0000-4000-8000-00000000000c','gap_fixture');
insert into storage.objects (bucket_id, name) values
('vendor-avatars','30000000-0000-4000-8000-00000000000b/avatar.png');

select ok((select relrowsecurity from pg_class where oid = 'stockkit.admins'::regclass), 'RLS on admins');
select ok((select relrowsecurity from pg_class where oid = 'stockkit.admin_audit'::regclass), 'RLS on admin_audit');
select ok((select relrowsecurity from pg_class where oid = 'stockkit.product_cost_changes'::regclass), 'RLS on product_cost_changes');

select ok(not has_function_privilege(role, fn, 'EXECUTE'), role || ' cannot execute ' || fn)
from unnest(array['anon','authenticated']) as role,
  unnest(array['stockkit.active_product_cap(uuid)','stockkit.vendor_is_paid(uuid)']) as fn;
select ok(not has_function_privilege('anon',
  'stockkit.record_stock_movement(uuid,numeric,text,text,integer)', 'EXECUTE'),
  'anon cannot execute record_stock_movement');

-- Vendor A.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"30000000-0000-4000-8000-00000000000a","role":"authenticated"}',true);

select is_empty($$select 1 from stockkit.admins$$, 'a vendor cannot see who the admins are');
select is_empty($$select 1 from stockkit.admin_audit$$, 'a vendor cannot read the admin audit trail');
select throws_ok($$insert into stockkit.admins (user_id) values ('30000000-0000-4000-8000-00000000000a')$$,
  '42501', null, 'a vendor cannot make itself an admin');
select throws_ok($$insert into stockkit.admin_audit (admin_id, action) values ('30000000-0000-4000-8000-00000000000a','forged')$$,
  '42501', null, 'a vendor cannot write the admin audit trail');

select results_eq($$select vendor_id from stockkit.vendor_entitlements$$,
  $$values ('30000000-0000-4000-8000-00000000000a'::uuid)$$,
  'a vendor reads only its own entitlement');

with upd as (
  update stockkit.vendors set name = 'hijack'
  where id = '30000000-0000-4000-8000-00000000000b' returning 1)
select is((select count(*)::int from upd), 0, 'a vendor cannot rename another vendor');
select throws_ok($$insert into stockkit.vendors (id, name) values ('30000000-0000-4000-8000-00000000000d','Squat')$$,
  '42501', null, 'a vendor cannot create a row for another user');
select throws_ok($$update stockkit.vendors set id = '30000000-0000-4000-8000-00000000000d'
  where id = '30000000-0000-4000-8000-00000000000a'$$,
  '42501', null, 'a vendor cannot re-key its row to another user');
select throws_ok($$delete from stockkit.vendors where id = '30000000-0000-4000-8000-00000000000a'$$,
  '42501', null, 'a vendor cannot delete its vendor row');

with del as (
  delete from stockkit.products where id = '31000000-0000-4000-8000-00000000000b' returning 1)
select is((select count(*)::int from del), 0, 'a vendor cannot delete another vendor product');
with del as (
  delete from stockkit.products where id = '31000000-0000-4000-8000-00000000000a' returning 1)
select is((select count(*)::int from del), 1, 'a vendor can delete its own unused product');

select throws_ok($$select 1 from stockkit.feedback$$, '42501', null, 'feedback cannot be read back by vendors');
select throws_ok($$select 1 from stockkit.rate_limits$$, '42501', null, 'vendors cannot read rate limit counters');

select lives_ok($$insert into storage.objects (bucket_id, name)
  values ('vendor-avatars','30000000-0000-4000-8000-00000000000a/avatar.png')$$,
  'a vendor uploads into its own avatar folder');
select throws_ok($$insert into storage.objects (bucket_id, name)
  values ('vendor-avatars','30000000-0000-4000-8000-00000000000b/planted.png')$$,
  '42501', null, 'a vendor cannot upload into another vendor folder');
with upd as (
  update storage.objects set metadata = '{}'::jsonb
  where bucket_id = 'vendor-avatars' and name = '30000000-0000-4000-8000-00000000000a/avatar.png' returning 1)
select is((select count(*)::int from upd), 1, 'a vendor can replace its own avatar');
with upd as (
  update storage.objects set metadata = '{}'::jsonb
  where bucket_id = 'vendor-avatars' and name = '30000000-0000-4000-8000-00000000000b/avatar.png' returning 1)
select is((select count(*)::int from upd), 0, 'a vendor cannot replace another vendor avatar');

-- Storage blocks SQL deletes unless this is set, which would hide the policy.
select set_config('storage.allow_delete_query','true',true);
with del as (
  delete from storage.objects
  where bucket_id = 'vendor-avatars' and name = '30000000-0000-4000-8000-00000000000b/avatar.png' returning 1)
select is((select count(*)::int from del), 0, 'a vendor cannot delete another vendor avatar');
with del as (
  delete from storage.objects
  where bucket_id = 'vendor-avatars' and name = '30000000-0000-4000-8000-00000000000a/avatar.png' returning 1)
select is((select count(*)::int from del), 1, 'a vendor can delete its own avatar');

-- An admin reads both admin tables but still cannot write them.
select set_config('request.jwt.claims','{"sub":"30000000-0000-4000-8000-00000000000c","role":"authenticated"}',true);
select isnt_empty($$select 1 from stockkit.admins where user_id = '30000000-0000-4000-8000-00000000000c'$$,
  'an admin reads the admin list');
select isnt_empty($$select 1 from stockkit.admin_audit where action = 'gap_fixture'$$,
  'an admin reads the audit trail');
select throws_ok($$insert into stockkit.admin_audit (admin_id, action) values ('30000000-0000-4000-8000-00000000000c','forged')$$,
  '42501', null, 'an admin session cannot write the audit trail directly');

reset role;
set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select throws_ok($$select 1 from stockkit.admins$$, '42501', null, 'anon cannot read admins');
select throws_ok($$select 1 from stockkit.admin_audit$$, '42501', null, 'anon cannot read the audit trail');
select throws_ok($$select 1 from stockkit.feedback$$, '42501', null, 'anon cannot read feedback');
select throws_ok($$select 1 from stockkit.rate_limits$$, '42501', null, 'anon cannot read rate limit counters');
select isnt_empty($$select 1 from storage.objects where bucket_id = 'vendor-avatars'$$,
  'avatars are publicly readable');
select throws_ok($$insert into storage.objects (bucket_id, name)
  values ('vendor-avatars','30000000-0000-4000-8000-00000000000b/anon.png')$$,
  '42501', null, 'anon cannot upload an avatar');
reset role;

select * from finish();
rollback;
