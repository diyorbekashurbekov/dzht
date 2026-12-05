-- «Дүниежүзі тарихы» дерекқоры, 1-бөлік: кіру, курс ашу, тақырыптар, тоқтаған жер.
-- Бір рет іске қосылады. RLS – «кім нені көре алады» деген ереже, дерекқордың өзінде тұрады.

create schema if not exists private;

-- ---------- Мұғалім ----------
-- Бұл кестеге сайттан ешкім жете алмайды. Поштаңды Supabase бетінде өзің қосасың.
create table public.admins (
  email text primary key check (email = lower(email))
);
alter table public.admins enable row level security;

-- Кірген адамның поштасы. Тек Google арқылы кіргендер есепке алынады.
create function private.my_email() returns text
language sql stable set search_path = '' as $$
  select case when coalesce(auth.jwt() -> 'app_metadata' -> 'providers', '[]'::jsonb) ? 'google'
    then lower(auth.jwt() ->> 'email') end
$$;

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.email = private.my_email())
$$;

-- ---------- Курс кімге ашық ----------
-- Оқушы әлі кірмеген болса да, поштасын алдын ала қосып қоюға болады.
create table public.course_access (
  email text primary key check (email = lower(trim(email))),
  opened_at timestamptz not null default now()
);
alter table public.course_access enable row level security;

create function public.has_access() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin()
    or exists (select 1 from public.course_access c where c.email = private.my_email())
$$;

create policy "мұғалім курс ашады" on public.course_access
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- ---------- Кірген оқушылар ----------
create table public.students (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text,
  first_seen timestamptz not null default now()
);
alter table public.students enable row level security;
create policy "мұғалім оқушыларды көреді" on public.students
  for select to authenticated using ((select private.is_admin()));

create function private.add_student() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.students (id, email, name)
  values (new.id, lower(coalesce(new.email, '')), new.raw_user_meta_data ->> 'full_name')
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_student_signed_up after insert on auth.users
  for each row execute function private.add_student();

-- ---------- Тақырыптар ----------
create table public.topics (
  number int primary key check (number > 0),
  title text not null,
  seconds int not null default 0 check (seconds >= 0),
  visible boolean not null default false
);
alter table public.topics enable row level security;
create policy "бағдарлама бәріне көрінеді" on public.topics
  for select to anon, authenticated using (visible);
create policy "мұғалім тақырыптарды басқарады" on public.topics
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- ---------- Оқушының тоқтаған жері ----------
create table public.progress (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  topic_number int not null references public.topics (number) on update cascade on delete cascade,
  seconds int not null default 0 check (seconds >= 0),
  done boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, topic_number)
);
alter table public.progress enable row level security;
-- Сабақтар ретімен: алдыңғы көрінетін тақырып бітпесе, келесісі жабық.
create function public.topic_unlocked(n int) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_admin() or coalesce((
    select exists (select 1 from public.progress p
      where p.user_id = auth.uid() and p.topic_number = prev.number and p.done)
    from (select max(t.number) as number from public.topics t where t.visible and t.number < n) prev
    where prev.number is not null), true)
$$;
create policy "оқушы өзінікін ғана көреді және жазады" on public.progress
  for all to authenticated
  using (user_id = (select auth.uid()) and (select public.has_access()))
  with check (user_id = (select auth.uid()) and (select public.has_access()) and public.topic_unlocked(topic_number));

create function private.touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;
create trigger progress_touch before update on public.progress
  for each row execute function private.touch();

-- ---------- Рұқсаттар ----------
revoke all on public.admins, public.course_access, public.students, public.topics, public.progress from anon, authenticated;
grant select on public.topics to anon, authenticated;
grant insert, update, delete on public.topics to authenticated;
grant select, insert, update, delete on public.course_access, public.progress to authenticated;
grant select on public.students to authenticated;
grant usage on schema private to authenticated;
revoke execute on all functions in schema private from public;
grant execute on function private.my_email(), private.is_admin() to authenticated;
revoke execute on function public.has_access(), public.topic_unlocked(int) from public, anon;
grant execute on function public.has_access(), public.topic_unlocked(int) to authenticated;

-- ---------- Тегін алғашқы сабақ (2026-12-05) ----------
create function public.is_free(n int) returns boolean
language sql stable security definer set search_path = '' as $$
  select n = (select min(t.number) from public.topics t where t.visible)
$$;
revoke execute on function public.is_free(int) from public, anon;
grant execute on function public.is_free(int) to authenticated;
drop policy "оқушы өзінікін ғана көреді және жазады" on public.progress;
create policy "оқушы өзінікін ғана көреді және жазады" on public.progress
  for all to authenticated
  using (user_id = (select auth.uid()) and ((select public.has_access()) or public.is_free(topic_number)))
  with check (user_id = (select auth.uid()) and (
    ((select public.has_access()) and public.topic_unlocked(topic_number))
    or (public.is_free(topic_number) and (select private.my_email()) is not null)));

-- ---------- Курс мазмұны: тесттер, ДЖТ нұсқалары, материалдар (2026-12-05) ----------
-- Толық нұсқасы Supabase-тегі «course_content» миграциясында: can_study(), am_admin(), is_trial(),
-- lesson_tests / materials / variants кестелері және «materials» жабық қоймасы (жол = <тақырып>/<сурет>).
-- Оқу: мұғалім; курсы ашық оқушы; тегін 1-сабақ пен сынақ тесті (ең кіші ДЖТ нұсқасы) — Google арқылы кірген оқушы.
-- Жазу: тек мұғалім (private.is_admin()).

-- ---------- Поштамен кіру (2026-12-06) ----------
-- private.my_email() енді Google-мен бірге «email» (поштаға келген код) кірушілерді де таниды,
-- тек пошта расталған болса (auth.users.email_confirmed_at). Миграция: email_otp_login.
