create type public.app_role as enum ('admin');
create type public.booking_status as enum ('pending', 'confirmed', 'cancelled');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users read own roles" on public.user_roles for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create table public.availability_slots (
  id uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null unique,
  duration_minutes integer not null default 180,
  is_open boolean not null default true,
  created_at timestamptz not null default now(),
  constraint availability_duration_valid check (duration_minutes between 30 and 720)
);
create index availability_slots_open_start_idx on public.availability_slots (is_open, starts_at);
grant select, insert, update, delete on public.availability_slots to authenticated;
grant all on public.availability_slots to service_role;
alter table public.availability_slots enable row level security;
create policy "Admins read slots" on public.availability_slots for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins create slots" on public.availability_slots for insert to authenticated with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins update slots" on public.availability_slots for update to authenticated using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins delete slots" on public.availability_slots for delete to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

create table public.booking_requests (
  id uuid primary key default gen_random_uuid(),
  slot_id uuid references public.availability_slots(id) on delete restrict,
  client_name text not null,
  email text not null,
  phone text not null,
  tattoo_idea text not null,
  body_area text not null,
  size_cm text not null,
  status public.booking_status not null default 'pending',
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint booking_name_len check (char_length(client_name) between 2 and 100),
  constraint booking_email_len check (char_length(email) between 5 and 255),
  constraint booking_phone_len check (char_length(phone) between 8 and 30),
  constraint booking_idea_len check (char_length(tattoo_idea) between 10 and 1500),
  constraint booking_area_len check (char_length(body_area) between 2 and 100),
  constraint booking_size_len check (char_length(size_cm) between 1 and 50)
);
create unique index booking_requests_active_slot_unique on public.booking_requests (slot_id) where status <> 'cancelled' and slot_id is not null;
create index booking_requests_slot_id_idx on public.booking_requests (slot_id);
create index booking_requests_created_at_idx on public.booking_requests (created_at desc);
grant select, update on public.booking_requests to authenticated;
grant all on public.booking_requests to service_role;
alter table public.booking_requests enable row level security;
create policy "Admins read bookings" on public.booking_requests for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins update bookings" on public.booking_requests for update to authenticated using ((select public.has_role((select auth.uid()), 'admin'))) with check ((select public.has_role((select auth.uid()), 'admin')));

create or replace function public.touch_updated_at() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;
create trigger booking_requests_touch before update on public.booking_requests for each row execute function public.touch_updated_at();