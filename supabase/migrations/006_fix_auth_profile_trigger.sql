-- Auth inserts run in the auth schema. Fix the search path and explicitly
-- qualify profiles so the signup trigger can reliably find the public table.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null then
    raise exception 'Cannot create a user profile without an email address.';
  end if;

  insert into public.profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', 'New User'),
    new.email,
    'field_officer'
  );
  return new;
end;
$$;
