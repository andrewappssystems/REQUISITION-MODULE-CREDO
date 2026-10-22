create or replace function public.is_finance()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role::text = 'finance'
      and active = true
  );
$$;

create policy "revenue: finance read"
  on public.revenue_entries for select
  using (public.is_finance());

create policy "revenue: finance insert"
  on public.revenue_entries for insert
  with check (public.is_finance() and entered_by = auth.uid());
