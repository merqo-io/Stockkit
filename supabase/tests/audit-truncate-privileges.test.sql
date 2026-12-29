begin;
select no_plan();

select ok(not has_table_privilege('service_role', relation, 'TRUNCATE'),
  relation || ': service role cannot truncate history')
from unnest(array['stockkit.admin_audit', 'stockkit.stock_movements']) as relation;
select ok(has_table_privilege('service_role', relation, 'SELECT'),
  relation || ': service reads remain available')
from unnest(array['stockkit.admin_audit', 'stockkit.stock_movements']) as relation;
select ok(has_table_privilege('service_role', relation, 'INSERT'),
  relation || ': service appends remain available')
from unnest(array['stockkit.admin_audit', 'stockkit.stock_movements']) as relation;
select ok(not has_table_privilege('service_role', relation, 'UPDATE'),
  relation || ': previous update restriction remains')
from unnest(array['stockkit.admin_audit', 'stockkit.stock_movements']) as relation;
select ok(not has_table_privilege('service_role', relation, 'DELETE'),
  relation || ': previous delete restriction remains')
from unnest(array['stockkit.admin_audit', 'stockkit.stock_movements']) as relation;
select ok(not has_table_privilege('anon', relation, 'TRUNCATE'),
  relation || ': anonymous callers cannot truncate history')
from unnest(array['stockkit.admin_audit', 'stockkit.stock_movements']) as relation;
select ok(not has_table_privilege('authenticated', relation, 'TRUNCATE'),
  relation || ': authenticated callers cannot truncate history')
from unnest(array['stockkit.admin_audit', 'stockkit.stock_movements']) as relation;
select ok(has_table_privilege(owner.rolname, relation.oid, 'TRUNCATE'),
  relation.oid::regclass::text || ': owner maintenance remains available')
from pg_class relation join pg_roles owner on owner.oid = relation.relowner
where relation.oid in ('stockkit.admin_audit'::regclass, 'stockkit.stock_movements'::regclass);

-- Cost history is written only by its definer trigger, so no role may append.
select ok(not has_table_privilege(role, 'stockkit.product_cost_changes', privilege),
  'product_cost_changes: ' || role || ' lacks ' || privilege)
from unnest(array['service_role', 'anon', 'authenticated']) as role,
  unnest(array['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) as privilege;
select ok(has_table_privilege('service_role', 'stockkit.product_cost_changes', 'SELECT'),
  'product_cost_changes: service reads remain available');

set local role service_role;
select throws_ok($$ truncate stockkit.admin_audit $$, '42501', null,
  'service role cannot erase the admin audit trail');
select throws_ok($$ truncate stockkit.stock_movements $$, '42501', null,
  'service role cannot erase the stock movement trail');
select throws_ok($$ truncate stockkit.product_cost_changes $$, '42501', null,
  'service role cannot erase the cost history');
reset role;

select * from finish();
rollback;
