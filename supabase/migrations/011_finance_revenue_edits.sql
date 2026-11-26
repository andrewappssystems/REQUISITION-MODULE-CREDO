create policy "revenue: finance update"
  on public.revenue_entries for update
  using (public.is_finance())
  with check (public.is_finance());

create policy "revenue: finance delete"
  on public.revenue_entries for delete
  using (public.is_finance());
