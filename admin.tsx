import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarDays, LogOut, RefreshCw, ShieldCheck } from 'lucide-react';
import { Header, Footer } from '@/components/reiza/layout';
import { pageHead } from '@/lib/gallery';
import { getAdminData, manageSlot, updateBooking } from '@/lib/bookings.functions';
import { slotLabel, type Booking, type Slot } from '@/lib/booking';
import { supabase } from '@/integrations/supabase/client';

export const Route = createFileRoute('/admin')({
  head: () => pageHead('Área da artista — REIZA TATTOO', 'Acesso reservado à administração da REIZA TATTOO.'),
  component: AdminPage,
});

function AdminPage() {
  const queryClient = useQueryClient();
  const [sessionReady, setSessionReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [notice, setNotice] = useState('');
  const [startsAt, setStartsAt] = useState('');
  const [duration, setDuration] = useState('180');
  const [selectedSlots, setSelectedSlots] = useState<Record<string, string>>({});
  const getData = useServerFn(getAdminData);
  const changeBooking = useServerFn(updateBooking);
  const changeSlot = useServerFn(manageSlot);

  useEffect(() => {
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (alive) {
        setSignedIn(Boolean(data.session));
        setSessionReady(true);
      }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session));
      setSessionReady(true);
      if (!session) void queryClient.removeQueries({ queryKey: ['admin-data'] });
      else void queryClient.invalidateQueries({ queryKey: ['admin-data'] });
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, [queryClient]);

  const dataQuery = useQuery({
    queryKey: ['admin-data'],
    queryFn: () => getData(),
    enabled: sessionReady && signedIn,
    retry: false,
    refetchInterval: 30_000,
  });

  const bookingMutation = useMutation({
    mutationFn: (input: { id: string; status: 'pending' | 'confirmed' | 'cancelled'; slot_id: string | null; admin_notes: string }) => changeBooking({ data: input }),
    onSuccess: async (result) => {
      setNotice(result.ok ? 'Solicitação atualizada.' : result.error);
      await queryClient.invalidateQueries({ queryKey: ['admin-data'] });
    },
    onError: () => setNotice('Não foi possível atualizar a solicitação.'),
  });
  type SlotChangeInput = { action: 'create'; starts_at: string; duration_minutes: number } | { action: 'toggle'; id: string; is_open: boolean };
  const slotMutation = useMutation({
    mutationFn: (input: SlotChangeInput) => changeSlot({ data: input }),
    onSuccess: async (result) => {
      setNotice(result.ok ? 'Agenda atualizada.' : result.error);
      await queryClient.invalidateQueries({ queryKey: ['admin-data'] });
    },
    onError: () => setNotice('Não foi possível alterar a agenda.'),
  });

  const bookings = dataQuery.data?.bookings ?? [];
  const slots = dataQuery.data?.slots ?? [];
  const stats = useMemo(() => ({
    pending: bookings.filter((item) => item.status === 'pending').length,
    confirmed: bookings.filter((item) => item.status === 'confirmed').length,
    open: slots.filter((item) => item.is_open && Date.parse(item.starts_at) > Date.now()).length,
  }), [bookings, slots]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError('');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) setAuthError('Não foi possível entrar. Confira o e-mail e a senha da administradora.');
    else { setPassword(''); setNotice('Login realizado.'); }
  }

  async function signOut() {
    await supabase.auth.signOut();
    setNotice('Sessão encerrada.');
  }

  function updateStatus(booking: Booking, status: 'pending' | 'confirmed' | 'cancelled') {
    const slotId = status === 'cancelled' ? booking.slot_id : (selectedSlots[booking.id] ?? booking.slot_id);
    bookingMutation.mutate({ id: booking.id, status, slot_id: slotId, admin_notes: booking.admin_notes ?? '' });
  }

  return <><Header/><main className="section admin-page">
    {!sessionReady ? <div className="panel"><p>Verificando acesso…</p></div> : !signedIn ? <section className="auth-shell panel">
      <span className="eyebrow"><ShieldCheck size={14}/> ÁREA RESTRITA</span>
      <h1>Área da artista</h1>
      <p>Entre com o e-mail e a senha cadastrados para a administradora da REIZA TATTOO.</p>
      <form onSubmit={signIn}>
        <label className="field">E-mail<input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={255}/></label>
        <label className="field">Senha<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required/></label>
        {authError && <p className="form-error" role="alert">{authError}</p>}
        <button className="button primary" type="submit">Entrar no painel</button>
      </form>
      <p className="form-note" style={{marginTop:18}}>O acesso só é liberado para contas que tenham a função de administradora no banco de dados.</p>
    </section> : <>
      <div className="admin-top"><div><span className="eyebrow">PAINEL PRIVADO</span><h1>Agenda & solicitações</h1><p className="form-note">Gerencie os pedidos e os horários disponíveis.</p></div><button className="button outline" onClick={signOut}><LogOut size={16}/> Sair</button></div>
      {dataQuery.isLoading && <div className="panel" style={{marginTop:25}}>Carregando agenda…</div>}
      {dataQuery.isError && <div className="panel" style={{marginTop:25}}><p className="form-error">Não foi possível carregar o painel. Faça login novamente ou confira a configuração do servidor.</p><button className="button outline" onClick={() => void dataQuery.refetch()}><RefreshCw size={15}/> Tentar novamente</button></div>}
      {dataQuery.data?.allowed === false && <div className="panel" style={{marginTop:25}}><h2>Acesso não autorizado</h2><p className="form-note">Sua conta está autenticada, mas ainda não possui a função de administradora. Peça ao responsável pelo banco de dados para liberar essa permissão.</p></div>}
      {dataQuery.data?.allowed && <>
        <div className="admin-stats"><div className="panel"><strong>{stats.pending}</strong><span>Solicitações pendentes</span></div><div className="panel"><strong>{stats.confirmed}</strong><span>Agendamentos confirmados</span></div><div className="panel"><strong>{stats.open}</strong><span>Horários abertos</span></div></div>
        {notice && <p className="form-note" role="status" style={{marginBottom:18}}>{notice}</p>}
        <section className="panel"><div className="admin-top"><h2>Solicitações recebidas</h2><button className="button outline" onClick={() => void dataQuery.refetch()}><RefreshCw size={15}/> Atualizar</button></div>
          {bookings.length === 0 ? <div className="empty-state"><h2>Nenhuma solicitação ainda</h2><p>Quando alguém enviar o formulário, o pedido aparecerá aqui.</p></div> : <div className="booking-list">{bookings.map((booking) => <BookingCard key={booking.id} booking={booking} slots={slots} selectedSlot={selectedSlots[booking.id] ?? booking.slot_id ?? ''} onSlotChange={(value) => setSelectedSlots((current) => ({...current, [booking.id]: value}))} onStatus={(status) => updateStatus(booking, status)} busy={bookingMutation.isPending}/>)}</div>}
        </section>
        <section className="panel" style={{marginTop:28}}><div className="admin-top"><div><span className="eyebrow"><CalendarDays size={14}/> DISPONIBILIDADE</span><h2>Adicionar horário</h2></div></div>
          <form className="admin-form" onSubmit={(event) => {event.preventDefault(); if (!startsAt) return; slotMutation.mutate({action:'create', starts_at:new Date(startsAt).toISOString(), duration_minutes:Number(duration)}); setStartsAt('');}}>
            <label className="field">Data e hora<input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} required/></label>
            <label className="field">Duração<select value={duration} onChange={(event) => setDuration(event.target.value)}><option value="60">1 hora</option><option value="120">2 horas</option><option value="180">3 horas</option><option value="240">4 horas</option><option value="300">5 horas</option><option value="360">6 horas</option></select></label>
            <button className="button primary" type="submit" disabled={slotMutation.isPending}>Abrir horário</button>
          </form>
          <div className="booking-list" style={{marginTop:22}}>{slots.filter((slot) => Date.parse(slot.starts_at) > Date.now()).map((slot) => <div className="admin-slot-row" key={slot.id}><span>{slotLabel(slot)} · {slot.duration_minutes/60}h · {slot.is_open?'Aberto':'Bloqueado'}</span><button className="button outline" onClick={() => slotMutation.mutate({action:'toggle',id:slot.id,is_open:!slot.is_open})}>{slot.is_open?'Bloquear':'Reabrir'}</button></div>)}</div>
        </section>
      </>}
    </>}
  </main><Footer/></>;
}

function BookingCard({booking, slots, selectedSlot, onSlotChange, onStatus, busy}: {booking: Booking; slots: Slot[]; selectedSlot: string; onSlotChange: (value: string) => void; onStatus: (status: 'pending'|'confirmed'|'cancelled') => void; busy: boolean}) {
  const available = slots.filter((slot) => slot.is_open && Date.parse(slot.starts_at) > Date.now());
  const badge = booking.status === 'pending' ? 'Pendente' : booking.status === 'confirmed' ? 'Confirmado' : 'Cancelado';
  return <article className="panel booking-card">
    <div className="booking-row"><div><h3>{booking.client_name}</h3><p>{booking.email}<br/>{booking.phone}</p></div><span className={`badge ${booking.status}`}>{badge}</span></div>
    <p className="detail-text"><strong>Ideia:</strong> {booking.tattoo_idea}<br/><strong>Local:</strong> {booking.body_area} · <strong>Tamanho:</strong> {booking.size_cm}<br/><strong>Recebido:</strong> {new Date(booking.created_at).toLocaleString('pt-BR')}</p>
    {booking.status !== 'cancelled' && <label className="field" style={{marginTop:15}}>Horário da sessão<select value={selectedSlot} onChange={(event) => onSlotChange(event.target.value)}><option value="">Sem horário definido</option>{available.map((slot) => <option value={slot.id} key={slot.id}>{slotLabel(slot)}</option>)}{booking.slot_id && !available.some((slot) => slot.id === booking.slot_id) && <option value={booking.slot_id}>Horário atual: {slots.find((slot) => slot.id === booking.slot_id) ? slotLabel(slots.find((slot) => slot.id === booking.slot_id)!) : 'indisponível'}</option>}</select></label>}
    <div className="dialog-actions" style={{marginTop:16}}>{booking.status !== 'confirmed' && <button className="button primary" disabled={busy || !selectedSlot} onClick={() => onStatus('confirmed')}>Confirmar</button>}{booking.status !== 'pending' && <button className="button outline" disabled={busy} onClick={() => onStatus('pending')}>Marcar pendente</button>}{booking.status !== 'cancelled' && <button className="button outline" disabled={busy} onClick={() => onStatus('cancelled')}>Cancelar</button>}</div>
  </article>;
}
