-- ============================================================================
-- security_tests.sql  - run each block SEPARATELY in the Supabase SQL editor.
-- Replace the <...> placeholders with real user ids from: select id, email, role, active from profiles;
-- Every block ends with ROLLBACK, so nothing is changed.
-- ============================================================================

-- T1 NOT SIGNED IN: expect "permission denied" for each
begin; set local role anon;
select count(*) from public.v_requisitions;
rollback;
begin; set local role anon;
select public.get_dashboard_kpis();
rollback;

-- T2 FINANCE user: dashboard must be refused; requisitions must be empty
begin; set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"<FINANCE_USER_ID>","role":"authenticated"}', true);
select public.get_dashboard_kpis();                 -- expect error: Not allowed.
rollback;
begin; set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"<FINANCE_USER_ID>","role":"authenticated"}', true);
select count(*) from public.v_requisitions;         -- expect 0
rollback;

-- T3 OCCUPANCY MANAGER: same as finance
begin; set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"<OCCUPANCY_USER_ID>","role":"authenticated"}', true);
select count(*) from public.v_spend_by_estate;      -- expect 0
rollback;

-- T4 FIELD OFFICER: sees only their own requests
begin; set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"<FIELD_OFFICER_ID>","role":"authenticated"}', true);
select count(*) from public.v_requisitions;        -- only their own
select public.get_dashboard_kpis();                 -- allowed
rollback;

-- T5 FIELD OFFICER cannot change protected columns on their own pending request
begin; set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"<FIELD_OFFICER_ID>","role":"authenticated"}', true);
update public.requisitions set paid_at = now() where requested_by = '<FIELD_OFFICER_ID>' and status = 'Pending';
rollback;                                           -- expect error: You can only edit the details...

-- T6 A DEACTIVATED user cannot re-activate themselves
begin; set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"<DEACTIVATED_USER_ID>","role":"authenticated"}', true);
update public.profiles set active = true where id = '<DEACTIVATED_USER_ID>';
rollback;                                           -- expect error: You cannot change your own role...

-- T7 NON-MANAGER cannot delete a request
begin; set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"<OFFICE_STAFF_ID>","role":"authenticated"}', true);
select public.soft_delete_requisition('<ANY_REQUEST_ID>', '<OFFICE_STAFF_ID>', 'test');
rollback;                                           -- expect error: Only managers can delete requests.

-- T8 Policy review: only the expected policies should exist
select tablename, policyname, cmd from pg_policies where schemaname = 'public' order by 1, 2;
