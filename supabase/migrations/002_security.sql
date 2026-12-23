-- SUSL Lost & Found: row level security, workflow functions, triggers, storage
-- Principle: clients get the smallest grants possible. Status changes go through functions.

---------------------------------------------------------------- helpers
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and role = 'admin' and not is_suspended) $$;

create or replace function public.is_active_user() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and not is_suspended) $$;

create or replace function public.can_see_item(p_item uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (
     select 1 from items i where i.id = p_item and (
       i.status in ('active','claim_approved','returned')
       or i.reporter_id = auth.uid()
       or is_admin()
       or exists (select 1 from claims c where c.item_id = i.id and c.claimant_id = auth.uid()))) $$;

create or replace function public.owns_item(p_item uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from items where id = p_item and reporter_id = auth.uid()) $$;

create or replace function public.notify(p_user uuid, p_kind text, p_title text, p_body text, p_link text)
returns void language sql security definer set search_path = public as
$$ insert into notifications(user_id, kind, title, body, link) values (p_user, p_kind, p_title, p_body, p_link) $$;

---------------------------------------------------------------- sign-up
-- Runs inside Supabase Auth: a non-university address cannot create an account.
create or replace function public.check_email_domain() returns trigger
language plpgsql security definer set search_path = public as $$
declare d text := lower(split_part(new.email, '@', 2));
begin
  if not exists (select 1 from allowed_email_domains a where d = a.domain or right(d, length(a.domain) + 1) = '.' || a.domain) then
    raise exception 'Only university email addresses can register';
  end if;
  return new;
end $$;
create trigger enforce_email_domain before insert or update of email on auth.users
  for each row execute function public.check_email_domain();

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
        n text := btrim(coalesce(m->>'full_name', ''));
begin
  -- role is never read from user metadata
  insert into profiles(id, email, full_name, student_id)
  values (new.id, new.email,
          case when char_length(n) between 2 and 100 then n else 'SUSL member' end,
          left(m->>'student_id', 30));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.sync_email() returns trigger
language plpgsql security definer set search_path = public as
$$ begin update profiles set email = new.email where id = new.id; return new; end $$;
create trigger on_auth_email_changed after update of email on auth.users
  for each row execute function public.sync_email();

---------------------------------------------------------------- validation
create or replace function public.validate_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.faculty_id is not null and not exists (select 1 from locations where id = new.faculty_id and kind = 'faculty') then
    raise exception 'Choose a valid faculty';
  end if;
  return new;
end $$;
create trigger validate_profile before insert or update on public.profiles
  for each row execute function public.validate_profile();

create or replace function public.validate_item() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.event_date is distinct from old.event_date then
    if new.event_date > (now() at time zone 'Asia/Colombo')::date then raise exception 'The date cannot be in the future'; end if;
  end if;
  if new.faculty_id is not null and not exists (select 1 from locations where id = new.faculty_id and kind = 'faculty') then
    raise exception 'Choose a valid faculty';
  end if;
  if exists (select 1 from unnest(new.verification_questions) q where char_length(btrim(q)) not between 5 and 200) then
    raise exception 'Each verification question needs 5 to 200 characters';
  end if;
  if tg_op = 'INSERT' and (select count(*) from items where reporter_id = new.reporter_id and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Daily report limit reached. Try again tomorrow';
  end if;
  return new;
end $$;
create trigger validate_item before insert or update on public.items
  for each row execute function public.validate_item();

create or replace function public.limit_images() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from item_images where item_id = new.item_id) >= 3 then raise exception 'A report can have at most 3 photos'; end if;
  return new;
end $$;
create trigger limit_images before insert on public.item_images
  for each row execute function public.limit_images();

---------------------------------------------------------------- grants
revoke all on all tables in schema public from anon, authenticated;

grant select on public.categories, public.locations, public.announcements to anon, authenticated;
grant select on public.item_images to anon, authenticated;
-- visitors never receive reporter_id, verification questions or moderation notes
grant select (id, type, title, description, category_id, location_id, location_detail, faculty_id,
              event_date, event_time, custody_status, status, expires_at, search, created_at)
  on public.items to anon;
grant select, delete on public.items to authenticated;
grant insert (type, title, description, category_id, location_id, location_detail, faculty_id, event_date,
              event_time, contact_preference, custody_status, verification_questions)
  on public.items to authenticated;
grant update (title, description, category_id, location_id, location_detail, faculty_id, event_date,
              event_time, contact_preference, custody_status, verification_questions)
  on public.items to authenticated;
grant select, insert, update, delete on public.item_private to authenticated;
grant insert, delete on public.item_images to authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, student_id, phone, faculty_id) on public.profiles to authenticated;
grant select, delete on public.claims to authenticated;          -- writes only via functions
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant insert, update, delete on public.categories, public.locations, public.announcements to authenticated;
grant select, insert, update on public.item_flags to authenticated;

---------------------------------------------------------------- row level security
do $$ declare t text; begin
  foreach t in array array['allowed_email_domains','locations','categories','profiles','items','item_private','item_images','claims','notifications','announcements','item_flags'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

create policy read_all on public.categories for select using (true);
create policy admin_write on public.categories for all to authenticated using (is_admin()) with check (is_admin());
create policy read_all on public.locations for select using (true);
create policy admin_write on public.locations for all to authenticated using (is_admin()) with check (is_admin());

create policy read_published on public.announcements for select using (is_published);
create policy admin_all on public.announcements for all to authenticated using (is_admin()) with check (is_admin());

create policy read_self_or_admin on public.profiles for select to authenticated using (id = auth.uid() or is_admin());
create policy update_self on public.profiles for update to authenticated
  using (id = auth.uid() and is_active_user()) with check (id = auth.uid());

create policy anon_read on public.items for select to anon using (status in ('active','returned'));
create policy read_visible on public.items for select to authenticated
  using (status in ('active','claim_approved','returned') or reporter_id = auth.uid() or can_see_item(id));
create policy insert_own on public.items for insert to authenticated
  with check (reporter_id = auth.uid() and is_active_user());
create policy update_own on public.items for update to authenticated
  using ((reporter_id = auth.uid() and status = 'active' and is_active_user()) or is_admin())
  with check (reporter_id = auth.uid() or is_admin());
create policy delete_own on public.items for delete to authenticated
  using ((reporter_id = auth.uid() and status in ('active','expired') and is_active_user()) or is_admin());

create policy owner_or_admin on public.item_private for all to authenticated
  using (owns_item(item_id) or is_admin()) with check ((owns_item(item_id) and is_active_user()) or is_admin());

create policy read_visible on public.item_images for select using (
  exists (select 1 from public.items i where i.id = item_id));   -- inherits the items policies
create policy insert_own on public.item_images for insert to authenticated with check (
  owns_item(item_id) and is_active_user() and path like auth.uid()::text || '/' || item_id::text || '/%');
create policy delete_own on public.item_images for delete to authenticated using (owns_item(item_id) or is_admin());

create policy parties_read on public.claims for select to authenticated
  using (claimant_id = auth.uid() or owns_item(item_id) or is_admin());
create policy withdraw_own on public.claims for delete to authenticated
  using (claimant_id = auth.uid() and status = 'pending');

create policy own_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy own_update on public.notifications for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

create policy read_own_or_admin on public.item_flags for select to authenticated using (user_id = auth.uid() or is_admin());
create policy insert_own on public.item_flags for insert to authenticated
  with check (user_id = auth.uid() and status = 'open' and is_active_user() and can_see_item(item_id));
create policy admin_update on public.item_flags for update to authenticated using (is_admin()) with check (is_admin());

---------------------------------------------------------------- claim workflow
create or replace function public.submit_claim(p_item uuid, p_answers jsonb, p_proof text, p_share_phone boolean, p_lost_item uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare i items; new_id uuid; n int; a jsonb := coalesce(p_answers, '[]'::jsonb);
begin
  if not is_active_user() then raise exception 'Your account cannot submit claims'; end if;
  select * into i from items where id = p_item for update;
  if i.id is null or i.type <> 'found' or i.status <> 'active' or i.expires_at < now() then raise exception 'This item is not open for claims'; end if;
  if i.reporter_id = auth.uid() then raise exception 'You cannot claim your own report'; end if;
  if jsonb_typeof(a) <> 'array' then raise exception 'Invalid answers'; end if;
  n := cardinality(i.verification_questions);
  if jsonb_array_length(a) <> n or exists (select 1 from jsonb_array_elements_text(a) x where char_length(btrim(x)) not between 1 and 500) then
    raise exception 'Answer every verification question';
  end if;
  if p_lost_item is not null and not exists (select 1 from items where id = p_lost_item and reporter_id = auth.uid() and type = 'lost' and status = 'active') then
    raise exception 'Linked lost report is not valid';
  end if;
  if exists (select 1 from claims where item_id = p_item and claimant_id = auth.uid()) then raise exception 'You have already claimed this item'; end if;
  -- keep each question beside its answer, so later edits to the report cannot change what was asked
  select coalesce(jsonb_agg(jsonb_build_object('q', q, 'a', a->>(o::int - 1)) order by o), '[]') into a
    from unnest(i.verification_questions) with ordinality u(q, o);
  insert into claims(item_id, claimant_id, lost_item_id, answers, proof, share_phone)
  values (p_item, auth.uid(), p_lost_item, a, p_proof, coalesce(p_share_phone, false)) returning id into new_id;
  perform notify(i.reporter_id, 'claim', 'New claim on "' || i.title || '"', 'Review the answers and proof of ownership.', '/claims/' || new_id);
  return new_id;
end $$;

-- The finder or an administrator decides. Nobody can decide their own claim.
create or replace function public.review_claim(p_claim uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare c claims; i items;
begin
  select * into c from claims where id = p_claim;
  if c.id is null then raise exception 'Claim not found'; end if;
  select * into i from items where id = c.item_id for update;
  select * into c from claims where id = p_claim for update;
  if not is_active_user() or c.claimant_id = auth.uid() or not (i.reporter_id = auth.uid() or is_admin()) then
    raise exception 'You are not allowed to review this claim';
  end if;
  if not ( (c.status = 'pending' and p_status in ('under_review','approved','rejected'))
        or (c.status = 'under_review' and p_status in ('approved','rejected'))
        or (c.status = 'approved' and p_status = 'rejected') ) then
    raise exception 'A % claim cannot be changed to %', c.status, p_status;
  end if;
  if p_status = 'approved' and i.status <> 'active' then raise exception 'This item is no longer open'; end if;
  update claims set status = p_status, decision_note = nullif(btrim(p_note), ''),
    holder_confirmed_at = null, claimant_confirmed_at = null,
    collection_place = case when p_status = 'approved' then collection_place end,
    collection_at = case when p_status = 'approved' then collection_at end
  where id = p_claim;
  if p_status = 'approved' then
    update items set status = 'claim_approved' where id = i.id;
  elsif c.status = 'approved' then
    update items set status = 'active' where id = i.id;
  end if;
  perform notify(c.claimant_id, 'claim', 'Claim ' || replace(p_status, '_', ' ') || ': ' || i.title, nullif(btrim(p_note), ''), '/claims/' || c.id);
end $$;

create or replace function public.schedule_collection(p_claim uuid, p_place text, p_at timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare c claims; i items;
begin
  select * into c from claims where id = p_claim for update;
  select * into i from items where id = c.item_id;
  if c.id is null or not is_active_user() or not (i.reporter_id = auth.uid() or is_admin()) then raise exception 'Not allowed'; end if;
  if c.status <> 'approved' then raise exception 'Approve the claim first'; end if;
  if char_length(btrim(coalesce(p_place, ''))) < 3 or p_at is null or p_at < now() then raise exception 'Give a place and a future time'; end if;
  update claims set collection_place = btrim(p_place), collection_at = p_at where id = p_claim;
  perform notify(c.claimant_id, 'recovery', 'Collection arranged: ' || i.title,
    btrim(p_place) || ', ' || to_char(p_at at time zone 'Asia/Colombo', 'DD Mon YYYY HH24:MI'), '/claims/' || c.id);
end $$;

-- Both sides confirm the handover. An administrator confirmation completes it alone.
create or replace function public.confirm_return(p_claim uuid)
returns void language plpgsql security definer set search_path = public as $$
declare c claims; i items; admin_only boolean;
begin
  select * into c from claims where id = p_claim for update;
  select * into i from items where id = c.item_id for update;
  if c.id is null or not is_active_user() or not (c.claimant_id = auth.uid() or i.reporter_id = auth.uid() or is_admin()) then raise exception 'Not allowed'; end if;
  if c.status <> 'approved' then raise exception 'Only an approved claim can be confirmed'; end if;
  admin_only := is_admin() and c.claimant_id <> auth.uid() and i.reporter_id <> auth.uid();
  update claims set
    claimant_confirmed_at = case when c.claimant_id = auth.uid() or admin_only then now() else claimant_confirmed_at end,
    holder_confirmed_at = case when i.reporter_id = auth.uid() or admin_only then now() else holder_confirmed_at end
  where id = p_claim returning * into c;
  if c.claimant_confirmed_at is not null and c.holder_confirmed_at is not null then
    update claims set status = 'returned' where id = p_claim;
    update claims set status = 'rejected', decision_note = 'The item was returned to its owner.'
      where item_id = i.id and id <> p_claim and status in ('pending','under_review');
    update items set status = 'returned' where id = i.id or id = c.lost_item_id;
    perform notify(c.claimant_id, 'recovery', 'Returned: ' || i.title, 'The handover is complete.', '/claims/' || c.id);
    perform notify(i.reporter_id, 'recovery', 'Returned: ' || i.title, 'Thank you for helping.', '/claims/' || c.id);
  end if;
end $$;

-- Contact details are revealed only to the two parties of an approved claim.
create or replace function public.claim_contacts(p_claim uuid)
returns table (party text, full_name text, email text, phone text)
language plpgsql stable security definer set search_path = public as $$
declare c claims; i items;
begin
  select * into c from claims where id = p_claim;
  select * into i from items where id = c.item_id;
  if c.id is null or c.status not in ('approved','returned') or not is_active_user()
     or not (c.claimant_id = auth.uid() or i.reporter_id = auth.uid() or is_admin()) then return; end if;
  return query
    select 'claimant', p.full_name, p.email, case when c.share_phone or is_admin() then p.phone end from profiles p where p.id = c.claimant_id
    union all
    select 'finder', p.full_name,
      case when i.contact_preference <> 'in_app' or is_admin() then p.email end,
      case when i.contact_preference = 'phone' or is_admin() then p.phone end
    from profiles p where p.id = i.reporter_id;
end $$;

---------------------------------------------------------------- item lifecycle
-- Owner marks a lost item as recovered without a claim.
create or replace function public.mark_recovered(p_item uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update items set status = 'returned' where id = p_item and type = 'lost' and status in ('active','expired')
    and reporter_id = auth.uid() and is_active_user();
  if not found then raise exception 'This report cannot be marked as recovered'; end if;
end $$;

create or replace function public.renew_item(p_item uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update items set status = 'active', expires_at = now() + interval '90 days'
    where id = p_item and reporter_id = auth.uid() and status in ('active','expired') and is_active_user();
  if not found then raise exception 'This report cannot be renewed'; end if;
end $$;

create or replace function public.expire_old_listings()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  -- auth.uid() is null for scheduled jobs; anon has no execute grant
  if auth.uid() is not null and not is_admin() then raise exception 'Administrators only'; end if;
  update items i set status = 'expired' where status = 'active' and expires_at < now()
    and not exists (select 1 from claims c where c.item_id = i.id and c.status in ('pending','under_review'));
  get diagnostics n = row_count;
  return n;
end $$;

---------------------------------------------------------------- matching
create or replace function public.match_score(l public.items, f public.items) returns int
language sql stable set search_path = public, extensions as $$
  select (case when l.category_id = f.category_id then 40 else 0 end
        + case when l.location_id = f.location_id then 20 else 0 end
        + greatest(0, 15 - abs(f.event_date - l.event_date))
        + round(25 * least(1, 2 * similarity(l.title || ' ' || l.description, f.title || ' ' || f.description))))::int $$;

create or replace function public.find_matches(p_item uuid)
returns table (id uuid, score int)
language plpgsql stable security definer set search_path = public, extensions as $$
declare s items;
begin
  select * into s from items where items.id = p_item;
  if s.id is null or not (s.reporter_id = auth.uid() or is_admin()) then return; end if;
  return query
    select o.id, case when s.type = 'lost' then match_score(s, o) else match_score(o, s) end
    from items o
    where o.type <> s.type and o.status = 'active' and o.reporter_id <> s.reporter_id and o.category_id = s.category_id
      and (case when s.type = 'lost' then o.event_date >= s.event_date - 1 else s.event_date >= o.event_date - 1 end)
    order by 2 desc limit 6;
end $$;

create or replace function public.notify_matches() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare o items; lost items; found_ items;
begin
  for o in select * from items where type <> new.type and status = 'active' and category_id = new.category_id and reporter_id <> new.reporter_id loop
    if new.type = 'lost' then lost := new; found_ := o; else lost := o; found_ := new; end if;
    if found_.event_date >= lost.event_date - 1 and match_score(lost, found_) >= 65 then
      perform notify(lost.reporter_id, 'match', 'Possible match for "' || lost.title || '"', found_.title, '/items/' || found_.id);
    end if;
  end loop;
  return new;
end $$;
create trigger notify_matches after insert on public.items for each row execute function public.notify_matches();

create or replace function public.notify_announcement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.is_published and (tg_op = 'INSERT' or not old.is_published) then
    insert into notifications(user_id, kind, title, body, link)
    select id, 'announcement', new.title, left(new.body, 200), '/' from profiles where not is_suspended;
  end if;
  return new;
end $$;
create trigger notify_announcement after insert or update on public.announcements
  for each row execute function public.notify_announcement();

---------------------------------------------------------------- administration
create or replace function public.admin_set_user(p_user uuid, p_role text, p_suspended boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Administrators only'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own role or access'; end if;
  update profiles set role = p_role, is_suspended = p_suspended where id = p_user;
end $$;

create or replace function public.admin_set_item_status(p_item uuid, p_status text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare i items;
begin
  if not is_admin() then raise exception 'Administrators only'; end if;
  if p_status not in ('active','removed','expired') then raise exception 'Returns and approvals go through claims'; end if;
  select * into i from items where id = p_item for update;
  if i.id is null then raise exception 'Report not found'; end if;
  if i.status in ('claim_approved','returned') and p_status <> 'removed' then raise exception 'Handle this report through its claim'; end if;
  update items set status = p_status, moderation_note = nullif(btrim(p_note), ''),
    expires_at = case when p_status = 'active' then now() + interval '90 days' else expires_at end where id = p_item;
  if p_status = 'removed' then
    update claims set status = 'rejected', decision_note = 'The listing was removed by an administrator.'
      where item_id = p_item and status in ('pending','under_review','approved');
  end if;
  perform notify(i.reporter_id, 'moderation', 'Your report "' || i.title || '" is now ' || p_status, nullif(btrim(p_note), ''), '/items/' || i.id);
end $$;

---------------------------------------------------------------- statistics
create or replace function public.public_stats() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'lost', count(*) filter (where type = 'lost'),
    'found', count(*) filter (where type = 'found'),
    -- a found return linked to a lost report counts once
    'returned', count(*) filter (where status = 'returned' and not (type = 'found' and exists (
        select 1 from claims c where c.item_id = items.id and c.status = 'returned' and c.lost_item_id is not null))))
  from items where status <> 'removed' $$;

create or replace function public.admin_analytics() returns json
language plpgsql stable security definer set search_path = public as $$
declare r json;
begin
  if not is_admin() then raise exception 'Administrators only'; end if;
  select json_build_object(
    'totals', public_stats(),
    'pending_claims', (select count(*) from claims where status in ('pending','under_review')),
    'recovery_pct', (select coalesce(round(100.0 * count(*) filter (where status = 'returned') / nullif(count(*), 0), 1), 0)
                     from items where type = 'lost' and status <> 'removed'),
    'top_categories', (select coalesce(json_agg(t), '[]') from (
        select c.name, count(*) as count from items i join categories c on c.id = i.category_id
        where i.type = 'lost' and i.status <> 'removed' group by c.name order by 2 desc limit 6) t),
    'top_locations', (select coalesce(json_agg(t), '[]') from (
        select l.name, count(*) as count from items i join locations l on l.id = i.location_id
        where i.type = 'lost' and i.status <> 'removed' group by l.name order by 2 desc limit 6) t),
    'monthly', (select json_agg(t order by t.start) from (
        select m as start, to_char(m, 'Mon YY') as month,
          (select count(*) from claims c where c.status = 'returned'
             and date_trunc('month', greatest(c.claimant_confirmed_at, c.holder_confirmed_at) at time zone 'Asia/Colombo') = m)
          + (select count(*) from items i where i.type = 'lost' and i.status = 'returned'
             and date_trunc('month', i.updated_at at time zone 'Asia/Colombo') = m
             and not exists (select 1 from claims c where c.lost_item_id = i.id and c.status = 'returned')) as recovered
        from generate_series(date_trunc('month', now() at time zone 'Asia/Colombo') - interval '11 months',
                             date_trunc('month', now() at time zone 'Asia/Colombo'), interval '1 month') m) t)
  ) into r;
  return r;
end $$;

---------------------------------------------------------------- function permissions
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_admin(), public.is_active_user(), public.can_see_item(uuid), public.owns_item(uuid) to authenticated;
grant execute on function public.public_stats() to anon, authenticated;
grant execute on function
  public.submit_claim(uuid, jsonb, text, boolean, uuid), public.review_claim(uuid, text, text),
  public.schedule_collection(uuid, text, timestamptz), public.confirm_return(uuid), public.claim_contacts(uuid),
  public.mark_recovered(uuid), public.renew_item(uuid), public.expire_old_listings(), public.find_matches(uuid),
  public.admin_set_user(uuid, text, boolean), public.admin_set_item_status(uuid, text, text), public.admin_analytics()
  to authenticated;

---------------------------------------------------------------- storage
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('item-images', 'item-images', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

-- upload only into <your id>/<your item id>/
create policy item_images_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'item-images' and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.items i where i.id::text = (storage.foldername(name))[2] and i.reporter_id = auth.uid())
  and public.is_active_user());
create policy item_images_read on storage.objects for select to anon, authenticated using (
  bucket_id = 'item-images' and exists (select 1 from public.item_images im where im.path = storage.objects.name));
create policy item_images_read_own on storage.objects for select to authenticated using (
  bucket_id = 'item-images' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
create policy item_images_remove on storage.objects for delete to authenticated using (
  bucket_id = 'item-images' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

---------------------------------------------------------------- realtime
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when undefined_object or duplicate_object then null; end $$;
