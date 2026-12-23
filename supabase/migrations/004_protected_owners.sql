-- Protect the designated project owners and grant them the existing admin role.
alter table public.profiles add column is_owner boolean not null default false;

create table public.protected_owner_emails (
  email text primary key check (email = lower(email))
);
alter table public.protected_owner_emails enable row level security;
revoke all on public.protected_owner_emails from public, anon, authenticated;

create or replace function public.is_protected_owner_email(p_email text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from protected_owner_emails
    where email = lower(coalesce(p_email, ''))
  )
$$;
revoke all on function public.is_protected_owner_email(text) from public, anon, authenticated;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and role = 'admin' and not is_suspended) $$;

create or replace function public.check_email_domain() returns trigger
language plpgsql security definer set search_path = public as $$
declare d text := lower(split_part(new.email, '@', 2));
begin
  if not public.is_protected_owner_email(new.email) and not exists (
    select 1 from allowed_email_domains a
    where d = a.domain or right(d, length(a.domain) + 1) = '.' || a.domain
  ) then
    raise exception 'Only university email addresses and designated owner accounts can register';
  end if;
  return new;
end $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
        n text := btrim(coalesce(m->>'full_name', ''));
        owner_account boolean := public.is_protected_owner_email(new.email);
begin
  insert into profiles(id, email, full_name, student_id, role, is_owner)
  values (new.id, new.email,
          case when char_length(n) between 2 and 100 then n else 'SUSL member' end,
          left(m->>'student_id', 30),
          case when owner_account then 'admin' else 'student' end,
          owner_account);
  return new;
end $$;

create or replace function public.sync_email() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update profiles
  set email = new.email,
      role = case when public.is_protected_owner_email(new.email) then 'admin' else role end,
      is_owner = public.is_protected_owner_email(new.email)
  where id = new.id;
  return new;
end $$;

create or replace function public.admin_set_user(p_user uuid, p_role text, p_suspended boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Administrators only'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own role or access'; end if;
  if exists (select 1 from profiles where id = p_user and (is_owner or public.is_protected_owner_email(email))) then
    raise exception 'Protected owner accounts cannot be changed';
  end if;
  update profiles set role = p_role, is_suspended = p_suspended where id = p_user;
end $$;
