-- Signup metadata is user-controlled, so it must never determine a profile's role.
create or replace function handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into profiles (id, full_name, email, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', 'New User'),
    new.email,
    'field_officer'
  );
  return new;
end;
$$;
