-- Function to automatically create a user profile in public.users when a new user signs up in auth.users
create or replace function public.handle_new_user()
returns trigger as $$
declare
  v_first_name text;
  v_last_name text;
  v_full_name text;
  v_role_id smallint;
begin
  -- 1. Try to get standard first/last name
  v_first_name := new.raw_user_meta_data->>'first_name';
  v_last_name := new.raw_user_meta_data->>'last_name';

  -- 2. Fallback for OAuth (Google typically sends full_name or name)
  if v_first_name is null then
    v_full_name := coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name');
    if v_full_name is not null then
      v_first_name := split_part(v_full_name, ' ', 1);
      v_last_name := substring(v_full_name from ' +(.*)');
    end if;
  end if;

  -- 3. Final Fallback — all new signups default to role_id = 1 (Pending Approval)
  v_first_name := coalesce(nullif(v_first_name, ''), 'New');
  v_last_name := coalesce(nullif(v_last_name, ''), 'User');
  v_role_id := 1::smallint;

  -- Ensure role_id is in the metadata immediately so their first JWT has it!
  if (new.raw_user_meta_data->>'role_id') is distinct from v_role_id::text then
    update auth.users
    set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('role_id', v_role_id)
    where id = new.id;
  end if;

  insert into public.users (id, email, first_name, last_name, phone_number, role_id, password)
  values (
    new.id,
    new.email,
    v_first_name,
    v_last_name,
    coalesce(nullif(new.raw_user_meta_data->>'phone_number', ''), '0000000000'),
    v_role_id,
    'supabase-auth-managed'
  )
  on conflict (id) do nothing;

  return new;
end;
$$ language plpgsql security definer;

-- Trigger to call the function on insert
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Sync public.users role_id back to auth.users (useful when admin changes roles)
create or replace function public.sync_user_role()
returns trigger as $$
begin
  if new.role_id is distinct from old.role_id then
    update auth.users
    set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('role_id', new.role_id)
    where id = new.id;
  end if;
  return new;
end;
$$ language plpgsql security definer;

-- Only trigger when role_id actually changes on update
drop trigger if exists on_public_user_role_changed on public.users;
create trigger on_public_user_role_changed
  after update of role_id on public.users
  for each row execute procedure public.sync_user_role();
