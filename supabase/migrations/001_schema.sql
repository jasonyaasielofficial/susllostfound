-- SUSL Lost & Found: tables, constraints, indexes
create extension if not exists pg_trgm;

-- Who may register. A row 'sab.ac.lk' also allows subdomains such as std.foc.sab.ac.lk.
create table public.allowed_email_domains (
  domain text primary key check (domain = lower(domain) and domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$')
);

create table public.locations (
  id bigint generated always as identity primary key,
  name text not null unique check (char_length(btrim(name)) between 2 and 80),
  kind text not null default 'facility' check (kind in ('faculty','facility','other')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id bigint generated always as identity primary key,
  name text not null unique check (char_length(btrim(name)) between 2 and 50),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 100),
  student_id text check (char_length(student_id) <= 30),
  phone text check (phone is null or phone ~ '^\+?[0-9 ()-]{7,20}$'),
  faculty_id bigint references public.locations(id) on delete set null,
  role text not null default 'student' check (role in ('student','staff','admin')),
  is_suspended boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  type text not null check (type in ('lost','found')),
  title text not null check (char_length(btrim(title)) between 3 and 80),
  description text not null check (char_length(btrim(description)) between 10 and 1000),
  category_id bigint not null references public.categories(id) on delete restrict,
  location_id bigint not null references public.locations(id) on delete restrict,
  location_detail text check (char_length(location_detail) <= 150),
  faculty_id bigint references public.locations(id) on delete set null,
  event_date date not null,
  event_time time,
  contact_preference text not null default 'email' check (contact_preference in ('email','phone','in_app')),
  custody_status text check (custody_status in ('with_finder','security_office','faculty_office','library_desk','other')),
  verification_questions text[] not null default '{}' check (cardinality(verification_questions) <= 3),
  status text not null default 'active' check (status in ('active','claim_approved','returned','expired','removed')),
  moderation_note text,
  expires_at timestamptz not null default now() + interval '90 days',
  search tsvector generated always as (to_tsvector('english', title || ' ' || description)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((type = 'found') = (custody_status is not null))
);
create index on public.items (type, status, created_at desc);
create index on public.items (reporter_id);
create index on public.items (category_id);
create index on public.items (location_id);
create index on public.items using gin (search);

-- Secrets live in their own table: row level security cannot hide single columns.
create table public.item_private (
  item_id uuid primary key references public.items(id) on delete cascade,
  identifying_info text check (char_length(identifying_info) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.item_images (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  path text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.item_images (item_id);

create table public.claims (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  claimant_id uuid not null references public.profiles(id) on delete cascade,
  lost_item_id uuid references public.items(id) on delete set null,
  answers jsonb not null default '[]',
  proof text not null check (char_length(btrim(proof)) between 10 and 1000),
  share_phone boolean not null default false,
  status text not null default 'pending' check (status in ('pending','under_review','approved','rejected','returned')),
  decision_note text check (char_length(decision_note) <= 500),
  collection_place text check (char_length(collection_place) <= 150),
  collection_at timestamptz,
  holder_confirmed_at timestamptz,
  claimant_confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (item_id, claimant_id)
);
create unique index one_winner_per_item on public.claims (item_id) where status in ('approved','returned');
create index on public.claims (claimant_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('claim','match','recovery','announcement','moderation')),
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.notifications (user_id, created_at desc);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 120),
  body text not null check (char_length(btrim(body)) between 3 and 2000),
  is_published boolean not null default true,
  author_id uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- "Report moderation": users flag suspicious listings
create table public.item_flags (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 5 and 300),
  status text not null default 'open' check (status in ('open','dismissed','actioned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (item_id, user_id)
);

create or replace function public.set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

do $$ declare t text; begin
  foreach t in array array['locations','categories','profiles','items','item_private','item_images','claims','notifications','announcements','item_flags'] loop
    execute format('create trigger %I_updated before update on public.%I for each row execute function public.set_updated_at()', t, t);
  end loop;
end $$;
