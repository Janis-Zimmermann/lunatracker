alter table public.profiles
  add column if not exists onboarding_completed boolean not null default false;

alter table public.profiles
  add column if not exists role text not null default 'owner';

notify pgrst, 'reload schema';
