-- Run on the dedicated Supabase project as its owner. No customer data here.
begin;
create table if not exists public.travel_requests (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 65536),
  created_at timestamptz not null default now()
);
alter table public.travel_requests enable row level security;
revoke all on public.travel_requests from public, anon, authenticated;
grant insert (id, owner_id, email, payload) on public.travel_requests to authenticated;
grant select on public.travel_requests to authenticated;
drop policy if exists request_own_insert on public.travel_requests;
create policy request_own_insert on public.travel_requests for insert to authenticated
with check (owner_id = (select auth.uid()) and email = (select auth.jwt()->>'email'));
drop policy if exists request_own_read on public.travel_requests;
create policy request_own_read on public.travel_requests for select to authenticated
using (owner_id = (select auth.uid()));
commit;
