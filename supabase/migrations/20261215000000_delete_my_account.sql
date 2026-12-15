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
