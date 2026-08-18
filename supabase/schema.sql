-- Marigold Daybook — run this once in the Supabase SQL editor.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- tables

create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  kind text not null default 'check' check (kind in ('check', 'count')),
  target int not null default 1 check (target between 1 and 999),
  unit text,
  icon text not null default 'sun',
  choices text[],
  pips boolean not null default false,
  is_public boolean not null default true,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists habits_user_idx on public.habits (user_id, created_at);

create table if not exists public.entries (
  habit_id uuid not null references public.habits on delete cascade,
  day date not null,
  user_id uuid not null references auth.users on delete cascade,
  value int not null default 0 check (value >= 0),
  kind_label text,
  updated_at timestamptz not null default now(),
  primary key (habit_id, day)
);

create index if not exists entries_user_day_idx on public.entries (user_id, day);

-- Gratitude, mood and notes. Private to the author, always — no policy
-- anywhere grants another account read access to this table.
create table if not exists public.journal (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  gratitude text[] not null default array['', '', ''],
  note text not null default '',
  mood int not null default 0 check (mood between 0 and 5),
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester uuid not null references auth.users on delete cascade,
  addressee uuid not null references auth.users on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  unique (requester, addressee),
  check (requester <> addressee)
);

-- ------------------------------------------------------------------ RLS

alter table public.profiles enable row level security;
alter table public.habits enable row level security;
alter table public.entries enable row level security;
alter table public.journal enable row level security;
alter table public.friendships enable row level security;

drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles
  for select to authenticated using (true);

drop policy if exists profiles_write_own on public.profiles;
create policy profiles_write_own on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists habits_own on public.habits;
create policy habits_own on public.habits
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists entries_own on public.entries;
create policy entries_own on public.entries
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists journal_own on public.journal;
create policy journal_own on public.journal
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists friendships_read on public.friendships;
create policy friendships_read on public.friendships
  for select to authenticated using (requester = auth.uid() or addressee = auth.uid());

drop policy if exists friendships_request on public.friendships;
create policy friendships_request on public.friendships
  for insert to authenticated with check (requester = auth.uid());

drop policy if exists friendships_accept on public.friendships;
create policy friendships_accept on public.friendships
  for update to authenticated using (addressee = auth.uid()) with check (addressee = auth.uid());

drop policy if exists friendships_remove on public.friendships;
create policy friendships_remove on public.friendships
  for delete to authenticated using (requester = auth.uid() or addressee = auth.uid());

-- ------------------------------------------------------------- streaks

-- Length of the current run ending today (or yesterday, if today is not
-- marked yet, so an unfinished day never reads as a broken streak).
create or replace function public.habit_streak(p_habit_id uuid, p_today date)
returns int
language sql
stable
set search_path = public
as $$
  with h as (
    select case when kind = 'count' then target else 1 end as goal
    from habits where id = p_habit_id
  ),
  done as (
    select e.day from entries e, h
    where e.habit_id = p_habit_id and e.day <= p_today and e.value >= h.goal
  ),
  anchor as (
    select case when exists (select 1 from done where day = p_today)
                then p_today else p_today - 1 end as a
  )
  select coalesce(count(*) filter (where gap = rn), 0)::int
  from (
    select (select a from anchor) - d.day as gap,
           row_number() over (order by d.day desc) - 1 as rn
    from done d where d.day <= (select a from anchor)
  ) runs;
$$;

revoke all on function public.habit_streak(uuid, date) from public, anon, authenticated;

-- What a friend is allowed to see: habit name, streak, and whether today
-- is marked. Nothing from public.journal is reachable from here.
create or replace function public.friend_streaks(p_today date)
returns table (
  friend_id uuid,
  username text,
  display_name text,
  habit_id uuid,
  habit_name text,
  icon text,
  streak int,
  done_today boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with friends as (
    select case when f.requester = auth.uid() then f.addressee else f.requester end as fid
    from friendships f
    where f.status = 'accepted'
      and (f.requester = auth.uid() or f.addressee = auth.uid())
  )
  select p.id, p.username, p.display_name, h.id, h.name, h.icon,
         public.habit_streak(h.id, p_today),
         exists (
           select 1 from entries e
           where e.habit_id = h.id and e.day = p_today
             and e.value >= (case when h.kind = 'count' then h.target else 1 end)
         )
  from friends fr
  join profiles p on p.id = fr.fid
  join habits h on h.user_id = fr.fid and h.archived = false and h.is_public = true
  order by p.username, h.created_at;
$$;

grant execute on function public.friend_streaks(date) to authenticated;

-- ------------------------------------------------- new account bootstrap

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  wanted text;
  candidate text;
  n int := 0;
  uid uuid := new.id;
begin
  wanted := lower(coalesce(new.raw_user_meta_data ->> 'username', ''));
  if wanted !~ '^[a-z0-9_]{3,20}$' then
    wanted := 'friend_' || left(replace(uid::text, '-', ''), 6);
  end if;

  candidate := wanted;
  while exists (select 1 from profiles where username = candidate) loop
    n := n + 1;
    candidate := left(wanted, 16) || '_' || n::text;
  end loop;

  insert into profiles (id, username, display_name)
  values (uid, candidate, nullif(new.raw_user_meta_data ->> 'display_name', ''));

  insert into habits (user_id, name, kind, target, unit, icon, pips, choices) values
    (uid, 'Lights out before 10pm', 'check', 1, null, 'moon', false, null),
    (uid, 'Drink 8 glasses of water', 'count', 8, 'glasses', 'drop', true, null),
    (uid, 'Read 10 pages', 'count', 10, 'pages', 'book', false, null),
    (uid, 'Move your body', 'check', 1, null, 'bolt', false,
      array['Walk', 'Run', 'Swim', 'Dance', 'Workout', 'Yoga', 'Cycle', 'Stretch']);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
