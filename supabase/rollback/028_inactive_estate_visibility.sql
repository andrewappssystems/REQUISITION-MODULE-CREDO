-- Removes the inactive-estate visibility policies, guard, and manager RPCs.
-- The estate deactivation metadata columns are retained to preserve their values.

drop policy if exists "hide inactive estates" on public.units;
drop policy if exists "hide inactive estates" on public.tenancies;
drop policy if exists "hide inactive estates" on public.tenants;
drop policy if exists "hide inactive estates" on public.rent_charges;
drop policy if exists "hide inactive estates" on public.rent_payments;
drop policy if exists "hide inactive estates" on public.arrears_opening;
drop policy if exists "hide inactive estates" on public.arrears_followups;
drop policy if exists "hide inactive estates" on public.estate_enforcement;
drop policy if exists "hide inactive estates" on public.security_deposits;
drop policy if exists "hide inactive estates" on public.unit_renovations;
drop policy if exists "hide inactive estates" on public.requisitions;
drop policy if exists "hide inactive estates" on public.revenue_entries;

drop policy if exists "estates: managers read all" on public.estates;
create policy "estates: staff read all"
  on public.estates for select
  using (public.is_staff_or_above());

drop trigger if exists estates_guard_deactivation on public.estates;

drop function if exists public.inactive_estates_summary();
drop function if exists public.reactivate_estate(uuid);
drop function if exists public.deactivate_estate(uuid, text, text);
drop function if exists public.estate_deactivation_preview(uuid);
drop function if exists public.guard_estate_deactivation();
drop function if exists public.tenant_is_visible(uuid);
drop function if exists public.estate_is_visible(uuid);
