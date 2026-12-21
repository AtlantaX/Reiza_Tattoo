import {describe,it,expect} from 'vitest';
import {bookingSchema,slotsOverlap} from '@/lib/booking';
const valid={client_name:'Cliente Teste',email:'teste@example.com',phone:'11999999999',tattoo_idea:'Flores em linhas finas',body_area:'Braço',size_cm:'10 cm',slot_id:null,consent:true};
describe('Solicitações de agendamento',()=>{
 it('aceita solicitação sem horário quando não há disponibilidade',()=>expect(bookingSchema.safeParse(valid).success).toBe(true));
 it('exige autorização de contato',()=>expect(bookingSchema.safeParse({...valid,consent:false}).success).toBe(false));
 it('rejeita contato inválido',()=>expect(bookingSchema.safeParse({...valid,email:'invalido'}).success).toBe(false));
 it('detecta sobreposição para não oferecer sessões conflitantes',()=>expect(slotsOverlap({starts_at:'2027-01-10T13:00:00-03:00',duration_minutes:180},{starts_at:'2027-01-10T15:00:00-03:00',duration_minutes:180})).toBe(true));
 it('permite sessões consecutivas sem sobreposição',()=>expect(slotsOverlap({starts_at:'2027-01-10T13:00:00-03:00',duration_minutes:180},{starts_at:'2027-01-10T16:00:00-03:00',duration_minutes:180})).toBe(false));
});
