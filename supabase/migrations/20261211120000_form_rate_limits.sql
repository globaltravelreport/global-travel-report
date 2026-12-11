-- Shared form rate limiting (11 Dec 2026).
-- Works across serverless instances. Keys are salted hashes of the client IP,
-- never raw IPs. Only the service role can touch the table or call the function.

create table if not exists public.form_rate_limits (
  id bigint generated always as identity primary key,
  form text not null check (char_length(form) between 1 and 50),
  ip_hash text not null check (char_length(ip_hash) between 8 and 128),
  created_at timestamptz not null default now()
);

alter table public.form_rate_limits enable row level security;
revoke all on table public.form_rate_limits from public, anon, authenticated;

create index if not exists form_rate_limits_ip_idx
  on public.form_rate_limits (form, ip_hash, created_at desc);
create index if not exists form_rate_limits_form_idx
  on public.form_rate_limits (form, created_at desc);
create index if not exists form_rate_limits_created_idx
  on public.form_rate_limits (created_at);

-- Returns 'ok' (and records the attempt), 'ip_limit' or 'global_limit'.
create or replace function public.check_form_rate_limit(
  p_form text,
  p_ip_hash text,
  p_ip_max integer,
  p_global_max integer,
  p_window_seconds integer
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_since timestamptz := now() - make_interval(secs => greatest(p_window_seconds, 1));
  v_ip_count integer;
  v_global_count integer;
begin
  -- Housekeeping: drop rows older than a day.
  delete from public.form_rate_limits where created_at < now() - interval '1 day';

  select count(*) into v_ip_count
    from public.form_rate_limits
    where form = p_form and ip_hash = p_ip_hash and created_at >= v_since;
  if v_ip_count >= p_ip_max then
    return 'ip_limit';
  end if;

  select count(*) into v_global_count
    from public.form_rate_limits
    where form = p_form and created_at >= v_since;
  if v_global_count >= p_global_max then
    return 'global_limit';
  end if;

  insert into public.form_rate_limits (form, ip_hash) values (p_form, p_ip_hash);
  return 'ok';
end;
$$;

revoke all on function public.check_form_rate_limit(text, text, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.check_form_rate_limit(text, text, integer, integer, integer)
  to service_role;
