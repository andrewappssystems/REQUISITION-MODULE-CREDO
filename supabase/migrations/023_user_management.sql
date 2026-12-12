-- ============================================================================
-- 017_user_management.sql   (rename to the next unused migration number; run AFTER 016)
-- Lets a manager permanently delete a user without losing history, and adds the
-- first-login password change flag.
-- ============================================================================

alter table public.profiles add column if not exists must_change_password boolean not null default false;

-- Keep the person's name on records they created, so history survives deletion
alter table public.revenue_entries add column if not exists entered_by_name text;
alter table public.rent_payments   add column if not exists entered_by_name text;

update public.revenue_entries r set entered_by_name = p.full_name
  from public.profiles p where p.id = r.entered_by and r.entered_by_name is null;
update public.rent_payments r set entered_by_name = p.full_name
  from public.profiles p where p.id = r.entered_by and r.entered_by_name is null;

create or replace function public.set_entered_by_name()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.entered_by is not null and new.entered_by_name is null then
    select full_name into new.entered_by_name from public.profiles where id = new.entered_by;
  end if;
  return new;
end;
$$;
drop trigger if exists revenue_entered_by_name on public.revenue_entries;
create trigger revenue_entered_by_name before insert on public.revenue_entries
  for each row execute function public.set_entered_by_name();
drop trigger if exists payments_entered_by_name on public.rent_payments;
create trigger payments_entered_by_name before insert on public.rent_payments
  for each row execute function public.set_entered_by_name();

-- Every nullable foreign key that points at profiles(id) becomes ON DELETE SET NULL,
-- so deleting a user never fails and never deletes business records.
do $$
declare r record;
begin
  for r in
    select c.conname, c.conrelid::regclass::text as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.contype = 'f'
      and c.confrelid = 'public.profiles'::regclass
      and array_length(c.conkey, 1) = 1
      and c.confdeltype in ('a', 'r')
      and not a.attnotnull
  loop
    execute format(
      'alter table %s drop constraint %I, add constraint %I foreign key (%I) references public.profiles(id) on delete set null',
      r.tbl, r.conname, r.conname, r.col);
    raise notice 'Changed % (%) to ON DELETE SET NULL', r.tbl, r.col;
  end loop;
end;
$$;

-- VERIFY: no foreign key to profiles should still block deletion
-- select conrelid::regclass, conname, confdeltype from pg_constraint
--  where contype='f' and confrelid='public.profiles'::regclass;   -- confdeltype should be 'n'
