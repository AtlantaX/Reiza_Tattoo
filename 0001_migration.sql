create or replace function public.validate_slot() returns trigger language plpgsql set search_path = public as $$
begin
 perform pg_advisory_xact_lock(610021);
 if new.is_open then
  if new.starts_at <= now() then raise exception 'O horário deve estar no futuro'; end if;
  if exists (select 1 from public.availability_slots s where s.id <> new.id and s.is_open and s.starts_at < new.starts_at + make_interval(mins => new.duration_minutes) and new.starts_at < s.starts_at + make_interval(mins => s.duration_minutes)) then raise exception 'Horários sobrepostos'; end if;
 end if;
 return new;
end $$;
create trigger availability_slots_validate before insert or update on public.availability_slots for each row execute function public.validate_slot();
create or replace function public.validate_booking_slot() returns trigger language plpgsql set search_path = public as $$
declare slot public.availability_slots;
begin
 if new.status = 'confirmed' and new.slot_id is null then raise exception 'Confirmação precisa de horário'; end if;
 if new.slot_id is not null and new.status <> 'cancelled' and (tg_op = 'INSERT' or new.slot_id is distinct from old.slot_id or new.status is distinct from old.status) then
  select * into slot from public.availability_slots where id = new.slot_id for update;
  if not found or not slot.is_open or slot.starts_at <= now() then raise exception 'Horário indisponível'; end if;
 end if;
 return new;
end $$;
create trigger booking_requests_validate before insert or update on public.booking_requests for each row execute function public.validate_booking_slot();