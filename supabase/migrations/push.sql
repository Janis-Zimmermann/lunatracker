create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;

drop policy if exists push_subscriptions_select_own on public.push_subscriptions;
create policy push_subscriptions_select_own
  on public.push_subscriptions for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_insert_own on public.push_subscriptions;
create policy push_subscriptions_insert_own
  on public.push_subscriptions for insert
  to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists push_subscriptions_delete_own on public.push_subscriptions;
create policy push_subscriptions_delete_own
  on public.push_subscriptions for delete
  to authenticated
  using (user_id = (select auth.uid()));

grant select, insert, delete on public.push_subscriptions to authenticated;
grant select, delete on public.push_subscriptions to service_role;

create table if not exists public.push_notification_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  method_id uuid not null,
  event_date date not null,
  notification_type text not null check (notification_type in ('reminder', 'followup')),
  sent_at timestamptz not null default now(),
  unique (user_id, method_id, event_date, notification_type)
);

alter table public.push_notification_log enable row level security;
revoke all on public.push_notification_log from anon, authenticated;
grant select, insert on public.push_notification_log to service_role;

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  delete from public.push_notification_log where user_id = current_user_id;
  delete from public.push_subscriptions where user_id = current_user_id;
  delete from public.contraception_events where user_id = current_user_id;
  delete from public.contraception_methods where user_id = current_user_id;
  delete from public.daily_logs where user_id = current_user_id;
  delete from public.periods where user_id = current_user_id;
  delete from public.profiles where user_id = current_user_id;
  delete from auth.users where id = current_user_id;
end;
$$;

revoke all on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;

notify pgrst, 'reload schema';
