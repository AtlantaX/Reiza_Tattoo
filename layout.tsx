import { Link } from '@tanstack/react-router';
import { ArrowUpRight, Menu, X, Sparkles } from 'lucide-react';
import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useNavigate } from '@tanstack/react-router';
export function Brand() { return <span className="brand">REIZA<span className="brand-star">✳</span><small>TATTOO</small></span>; }
export function Header() {
 const [open,setOpen] = useState(false);
 return <header className="site-header"><Link to="/" aria-label="REIZA TATTOO — início"><Brand/></Link><nav className={open?'nav open':'nav'} aria-label="Navegação principal"><Link to="/" activeOptions={{exact:true}} onClick={()=>setOpen(false)}>Início</Link><Link to="/artista" onClick={()=>setOpen(false)}>A artista</Link><Link to="/galeria" onClick={()=>setOpen(false)}>Trabalhos</Link><Link to="/agendar" onClick={()=>setOpen(false)}>Agendamento</Link><Link to="/admin" className="nav-admin" onClick={()=>setOpen(false)}>Área da artista <ArrowUpRight size={14}/></Link></nav><Link to="/agendar" className="button primary header-cta">Vamos criar sua tattoo <ArrowUpRight size={16}/></Link><button className="menu-button" aria-label={open?'Fechar menu':'Abrir menu'} onClick={()=>setOpen(!open)}>{open?<X/>:<Menu/>}</button></header>;
}
export function Footer() {return <footer className="site-footer"><Link to="/" aria-label="REIZA TATTOO — início"><Brand/></Link><p>Arte que fica. Histórias que continuam.</p><div><span>© REIZA TATTOO</span><Link to="/admin">Área da artista <ArrowUpRight size={13}/></Link></div></footer>;}
export function Marquee() {return <div className="art-strip" aria-hidden="true"><span>ARTE NA PELE</span><Sparkles/><span>IDENTIDADE EM CADA TRAÇO</span><Sparkles/><span>FEITA PARA VOCÊ</span><Sparkles/><span>ARTE NA PELE</span></div>;}
export function AuthReturn() {
 const navigate = useNavigate();
 useEffect(()=>{if (!window.location.hash.includes('access_token')) return; const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_IN'&&session) void navigate({to:'/admin'});}); return ()=>subscription.unsubscribe();},[navigate]);
 return null;
}
