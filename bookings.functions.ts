import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { bookingSchema, slotsOverlap, type Booking, type Slot } from './booking';

export const getAvailability = createServerFn({ method: 'GET' }).handler(async () => {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data: slots, error } = await supabaseAdmin.from('availability_slots').select('id, starts_at, duration_minutes, is_open').eq('is_open', true).gt('starts_at', new Date().toISOString()).order('starts_at').limit(300);
  if (error) throw new Error('Não foi possível carregar a disponibilidade. Tente novamente.');
  const { data: occupied, error: bookingError } = await supabaseAdmin.from('booking_requests').select('slot_id').neq('status', 'cancelled').not('slot_id', 'is', null).limit(1000);
  if (bookingError) throw new Error('Não foi possível verificar os horários.');
  const ids = new Set((occupied ?? []).map(row => row.slot_id));
  return (slots ?? []).filter(slot => !ids.has(slot.id)) as Slot[];
});
export const submitBooking = createServerFn({ method: 'POST' }).inputValidator((input) => bookingSchema.parse(input)).handler(async ({ data }) => {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  if (data.slot_id) {
    const { data: slot, error } = await supabaseAdmin.from('availability_slots').select('id, starts_at, is_open').eq('id', data.slot_id).single();
    if (error || !slot?.is_open || Date.parse(slot.starts_at) <= Date.now()) return { ok: false as const, error: 'Esse horário não está mais disponível. Escolha outro ou envie sem horário.' };
  }
  const { consent: _consent, ...record } = data;
  const { data: saved, error } = await supabaseAdmin.from('booking_requests').insert(record).select('id').single();
  if (error || !saved) return { ok: false as const, error: error?.code === '23505' ? 'Esse horário acabou de ser solicitado. Escolha outro.' : 'Não foi possível enviar. Seus dados não foram salvos; tente novamente.' };
  return { ok: true as const, id: saved.id };
});
export const getAdminData = createServerFn({ method: 'GET' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const { data: allowed, error } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
  if (error || !allowed) return { allowed: false as const, bookings: [] as Booking[], slots: [] as Slot[] };
  const [bookings, slots] = await Promise.all([
    context.supabase.from('booking_requests').select('*').order('created_at', { ascending: false }).order('id').limit(500),
    context.supabase.from('availability_slots').select('id, starts_at, duration_minutes, is_open').order('starts_at').limit(500),
  ]);
  if (bookings.error || slots.error) throw new Error('Não foi possível carregar a agenda.');
  return { allowed: true as const, bookings: (bookings.data ?? []) as Booking[], slots: (slots.data ?? []) as Slot[] };
});
export const updateBooking = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(input => z.object({ id: z.uuid(), status: z.enum(['pending', 'confirmed', 'cancelled']), slot_id: z.uuid().nullable(), admin_notes: z.string().max(1500) }).parse(input)).handler(async ({ context, data }) => {
  const { data: allowed } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
  if (!allowed) throw new Error('Acesso restrito à administradora.');
  if (data.status === 'confirmed' && !data.slot_id) return { ok: false, error: 'Selecione um horário para confirmar.' };
  const { id, ...values } = data;
  const { data: changed, error } = await context.supabase.from('booking_requests').update(values).eq('id', id).select('id').single();
  if (error || !changed) return { ok: false, error: error?.code === '23505' ? 'O horário já tem uma solicitação ativa.' : 'Não foi possível atualizar. Verifique se o horário está aberto e no futuro.' };
  return { ok: true, error: '' };
});
export const manageSlot = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator(input => z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), starts_at: z.iso.datetime({ offset: true }), duration_minutes: z.number().int().min(30).max(720) }),
  z.object({ action: z.literal('toggle'), id: z.uuid(), is_open: z.boolean() }),
]).parse(input)).handler(async ({ context, data }) => {
  const { data: allowed } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
  if (!allowed) throw new Error('Acesso restrito à administradora.');
  if (data.action === 'create') {
    if (Date.parse(data.starts_at) <= Date.now()) return { ok: false, error: 'Escolha um horário no futuro.' };
    const { data: existing } = await context.supabase.from('availability_slots').select('starts_at, duration_minutes').eq('is_open', true).limit(500);
    if ((existing ?? []).some(slot => slotsOverlap(slot, data))) return { ok: false, error: 'Esse horário se sobrepõe a outro horário aberto.' };
    const { error } = await context.supabase.from('availability_slots').insert({ starts_at: data.starts_at, duration_minutes: data.duration_minutes });
    return { ok: !error, error: error ? 'Não foi possível abrir o horário. Verifique se já existe ou se há sobreposição.' : '' };
  }
  const { error } = await context.supabase.from('availability_slots').update({ is_open: data.is_open }).eq('id', data.id);
  return { ok: !error, error: error ? 'Não foi possível alterar o horário.' : '' };
});
