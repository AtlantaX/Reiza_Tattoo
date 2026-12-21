import { z } from 'zod';
export const bookingSchema = z.object({
  client_name: z.string().trim().min(2, 'Informe seu nome completo.').max(100),
  email: z.email('Informe um e-mail válido.').max(255),
  phone: z.string().trim().min(8, 'Informe seu WhatsApp com DDD.').max(30).regex(/^[+\d\s()-]+$/, 'Use somente números, DDD e sinal de +.'),
  tattoo_idea: z.string().trim().min(10, 'Conte um pouco mais sobre sua ideia (mínimo 10 caracteres).').max(1500),
  body_area: z.string().trim().min(2, 'Informe o local do corpo.').max(100),
  size_cm: z.string().trim().min(1, 'Informe o tamanho aproximado.').max(50),
  slot_id: z.uuid().nullable(),
  consent: z.literal(true, { error: 'Autorize o contato para solicitar seu agendamento.' }),
});
export type BookingInput = z.infer<typeof bookingSchema>;
export type Slot = { id: string; starts_at: string; duration_minutes: number; is_open: boolean };
export type Booking = { id: string; slot_id: string | null; client_name: string; email: string; phone: string; tattoo_idea: string; body_area: string; size_cm: string; status: 'pending' | 'confirmed' | 'cancelled'; admin_notes: string | null; created_at: string; updated_at: string };
export function slotsOverlap(a: Pick<Slot, 'starts_at' | 'duration_minutes'>, b: Pick<Slot, 'starts_at' | 'duration_minutes'>) {
  const startA = Date.parse(a.starts_at), startB = Date.parse(b.starts_at);
  return startA < startB + b.duration_minutes * 60000 && startB < startA + a.duration_minutes * 60000;
}
export function slotLabel(slot: Pick<Slot, 'starts_at'>) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(slot.starts_at));
}
export function dayKey(date: Date) { return new Intl.DateTimeFormat('en-CA', {timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(date); }
