-- Preserve the existing audit history while adding a trustworthy edit timestamp.
alter table public.arrears_opening
  add column updated_at timestamptz;

update public.arrears_opening as opening
set as_of = public.arrears_charge_start() - 1,
    paid_till_text = coalesce(opening.paid_till_text, opening.paid_till_date::text),
    updated_at = (
      select max(audit.created_at)
      from public.app_audit_log as audit
      where audit.entity_table = 'arrears_opening'
        and coalesce(audit.new_data->>'tenancy_id', audit.old_data->>'tenancy_id')
          = opening.tenancy_id::text
    );

alter table public.arrears_opening
  add constraint arrears_opening_as_of_fixed
  check (as_of = public.arrears_charge_start() - 1);

create trigger arrears_opening_updated_at
  before insert or update on public.arrears_opening
  for each row execute function public.set_updated_at();
