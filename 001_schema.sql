begin;

-- ------------------------------------------------------------
-- Shared helper: refreshes updated_at whenever a row is updated.
-- ------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ------------------------------------------------------------
-- PROFILES: one row per Supabase Auth user; holds app settings.
-- Deleting the auth user deletes the profile and all its data.
-- (Renamed to users and detached from Supabase Auth by 002_auth.sql.)
-- ------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  timezone     text not null default 'UTC',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint profiles_timezone_not_blank check (char_length(btrim(timezone)) > 0)
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------
-- Creates the profile row automatically when a user signs up.
-- (Removed by 002_auth.sql.)
-- ------------------------------------------------------------
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ------------------------------------------------------------
-- GROUPS: a course or goal that tasks can be assigned to.
-- Used for the Groups with Progress feature.
-- ------------------------------------------------------------
create table public.groups (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  name       text not null,
  type       text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint groups_name_length check (char_length(btrim(name)) between 1 and 80),
  constraint groups_type_valid  check (type in ('course', 'goal')),
  constraint groups_user_name_unique unique (user_id, name),
  -- Required so tasks can reference (id, user_id) together.
  constraint groups_id_user_unique unique (id, user_id)
);

create trigger groups_set_updated_at
  before update on public.groups
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------
-- TASKS: the user's to-do items. completed_at is null until done.
-- A task can only join a group owned by the same user.
-- Deleting a group keeps its tasks and clears only group_id.
-- ------------------------------------------------------------
create table public.tasks (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  group_id     uuid,
  title        text not null,
  due_date     date,
  completed_at timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint tasks_title_length check (char_length(btrim(title)) between 1 and 200),
  -- Required so daily_top3 can reference (id, user_id) together.
  constraint tasks_id_user_unique unique (id, user_id),
  constraint tasks_group_same_owner
    foreign key (group_id, user_id)
    references public.groups (id, user_id)
    on delete set null (group_id)
);

create trigger tasks_set_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- Crunch View: tasks by user and due date.
create index tasks_user_due_date_idx on public.tasks (user_id, due_date);
-- Group progress and fast group deletion.
create index tasks_group_user_idx on public.tasks (group_id, user_id);

-- ------------------------------------------------------------
-- DAILY_TOP3: which tasks the user picked for a given day.
-- Max 3 per day (position 1 to 3), no repeats in the same day.
-- Only the owner's own tasks can be picked.
-- ------------------------------------------------------------
create table public.daily_top3 (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  task_id    uuid not null,
  plan_date  date not null,
  position   smallint not null,
  created_at timestamptz not null default now(),
  constraint daily_top3_position_valid check (position between 1 and 3),
  constraint daily_top3_user_date_position_unique unique (user_id, plan_date, position),
  constraint daily_top3_user_date_task_unique     unique (user_id, plan_date, task_id),
  constraint daily_top3_task_same_owner
    foreign key (task_id, user_id)
    references public.tasks (id, user_id)
    on delete cascade
);

-- Fast cleanup when a task is deleted.
create index daily_top3_task_user_idx on public.daily_top3 (task_id, user_id);

-- ------------------------------------------------------------
-- DAILY_LOG: one result per user per day, used to calculate
-- the Forgiving Streak. status: completed, frozen, or missed.
-- ------------------------------------------------------------
create table public.daily_log (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  log_date   date not null,
  status     text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint daily_log_status_valid check (status in ('completed', 'frozen', 'missed')),
  constraint daily_log_user_date_unique unique (user_id, log_date)
);

create trigger daily_log_set_updated_at
  before update on public.daily_log
  for each row execute function public.set_updated_at();

commit;
