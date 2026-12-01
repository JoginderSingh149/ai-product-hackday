-- InterviewMirror database. Paste into Supabase > SQL Editor and run once.
create schema if not exists private;

create table public.runs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created timestamptz not null default now(),
  planned int not null check (planned between 1 and 10),
  delivery boolean not null default true
);
create table public.attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  run_id bigint not null references public.runs(id) on delete cascade,
  q int not null check (q between 0 and 9),
  attempt int not null,
  created timestamptz not null default now(),
  transcript text not null check (char_length(transcript) between 1 and 8000),
  measures jsonb not null check (octet_length(measures::text) < 40000),
  feedback jsonb,
  status text not null default 'pending' check (status in ('pending','working','done','failed','limit')),
  claimed_at timestamptz,
  disputed boolean not null default false,
  unique (run_id, q, attempt)
);
-- Kept when an account is deleted (without the user), so deleting and re-creating accounts cannot reset the shared limit.
create table public.ai_calls (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  at timestamptz not null default now()
);
create index on public.runs (user_id);
create index on public.attempts (user_id);
create index on public.ai_calls (at);

-- Nobody gets anything by default; then signed-in users get exactly what the page needs.
alter table public.runs enable row level security;
alter table public.attempts enable row level security;
alter table public.ai_calls enable row level security;
revoke all on public.runs, public.attempts, public.ai_calls from anon, authenticated;
grant select, delete on public.runs to authenticated;
grant insert (planned, delivery) on public.runs to authenticated;
grant select on public.attempts to authenticated;
grant insert (run_id, q, transcript, measures) on public.attempts to authenticated;
grant update (disputed) on public.attempts to authenticated;
grant select, update on public.attempts to service_role;

create policy "own runs: read" on public.runs for select to authenticated using (user_id = (select auth.uid()));
create policy "own runs: add" on public.runs for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own runs: delete" on public.runs for delete to authenticated using (user_id = (select auth.uid()));
create policy "own attempts: read" on public.attempts for select to authenticated using (user_id = (select auth.uid()));
create policy "own attempts: add" on public.attempts for insert to authenticated with check (
  user_id = (select auth.uid()) and exists (select 1 from public.runs r where r.id = run_id and r.user_id = (select auth.uid()) and q < r.planned));
create policy "own attempts: flag" on public.attempts for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create function private.limit_runs() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.runs where user_id = new.user_id) >= 200 then raise exception 'You have reached the limit of 200 interviews. Delete some first.'; end if;
  return new;
end $$;
create trigger limit_runs before insert on public.runs for each row execute function private.limit_runs();

create function private.number_attempt() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.runs where id = new.run_id and user_id = new.user_id for update; -- one at a time per interview
  select count(*) + 1 into new.attempt from public.attempts a where a.run_id = new.run_id and a.q = new.q;
  if new.attempt > 10 then raise exception 'You have reached the limit of 10 attempts for this question.'; end if;
  return new;
end $$;
create trigger number_attempt before insert on public.attempts for each row execute function private.number_attempt();

-- Called only by the feedback function: checks ownership and limits, and reserves one AI call.
create function public.claim_feedback(p_attempt bigint, p_user uuid, p_user_limit int, p_all_limit int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.attempts;
begin
  perform pg_advisory_xact_lock(770001);
  select * into a from public.attempts where id = p_attempt and user_id = p_user for update;
  if not found then return jsonb_build_object('verdict', 'missing'); end if;
  if a.status = 'done' then return jsonb_build_object('verdict', 'done'); end if;
  if a.status = 'working' and a.claimed_at > now() - interval '3 minutes' then return jsonb_build_object('verdict', 'working'); end if;
  if (select count(*) from public.ai_calls where user_id = p_user and at > now() - interval '1 day') >= p_user_limit
     or (select count(*) from public.ai_calls where at > now() - interval '1 day') >= p_all_limit then
    update public.attempts set status = 'limit' where id = a.id;
    return jsonb_build_object('verdict', 'limit');
  end if;
  insert into public.ai_calls (user_id) values (p_user);
  update public.attempts set status = 'working', claimed_at = now() where id = a.id;
  return jsonb_build_object('verdict', 'go', 'q', a.q, 'transcript', a.transcript);
end $$;
revoke all on function public.claim_feedback(bigint, uuid, int, int) from public, anon, authenticated;
grant execute on function public.claim_feedback(bigint, uuid, int, int) to service_role;

-- Lets a signed-in user delete their own account and everything in it.
create function public.delete_me() returns void language sql security definer set search_path = '' as $$
  delete from auth.users where id = auth.uid();
$$;
revoke all on function public.delete_me() from public, anon;
grant execute on function public.delete_me() to authenticated;
