create table public.imposter_rooms (
  code text primary key check (code ~ '^[A-Z2-9]{6}$'),
  version bigint not null default 1 check (version > 0),
  state jsonb not null,
  updated_at timestamptz not null default now()
);
create index imposter_rooms_updated_at_idx on public.imposter_rooms(updated_at);

create table public.imposter_presence (
  room_code text not null references public.imposter_rooms(code) on delete cascade,
  player_id uuid not null,
  last_seen timestamptz not null default now(),
  primary key (room_code, player_id)
);

create table public.imposter_request_limits (
  key text primary key,
  bucket bigint not null,
  hits integer not null
);

alter table public.imposter_rooms enable row level security;
alter table public.imposter_presence enable row level security;
alter table public.imposter_request_limits enable row level security;
revoke all on public.imposter_rooms, public.imposter_presence, public.imposter_request_limits from public, anon, authenticated;
grant select, insert, update, delete on public.imposter_rooms, public.imposter_presence, public.imposter_request_limits to service_role;

create function public.imposter_check_limit(p_key text, p_bucket bigint, p_max integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  insert into public.imposter_request_limits as limits (key, bucket, hits)
  values (p_key, p_bucket, 1)
  on conflict (key) do update set
    bucket = excluded.bucket,
    hits = case when limits.bucket = excluded.bucket then limits.hits + 1 else 1 end
  returning hits into n;
  return n <= p_max;
end;
$$;
revoke all on function public.imposter_check_limit(text, bigint, integer) from public, anon, authenticated;
grant execute on function public.imposter_check_limit(text, bigint, integer) to service_role;
