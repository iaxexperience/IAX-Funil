import { Link, Navigate } from '@tanstack/react-router';
import { canAccess, homeFor, roleLabel, type ShellArea } from '@/features/users/roles';
import { MessagesSquare, Columns3, CalendarDays, Users, Plug, ShieldCheck, LogOut, LogIn, Plus, MessageCircle, Instagram, AlarmClock, LifeBuoy, Menu, BookOpen, UserCog, BarChart3 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSales } from './data';
import { supabase } from '@/integrations/supabase/client';
import { initials, stages, icpScore, icpLabel } from './model';
import { useState, type ReactNode } from 'react';
import { useTicketNotices } from '@/features/support/data';
import { TicketNotificationBell } from '@/features/support/notification-bell';

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <div className={`brand ${light ? 'light' : ''}`}>
      {/* PNG 3D com fundo transparente; a versão "dark" tem contorno luminoso para fundos azuis. */}
      <img className="brand-img" src="/img/iax-logo-nova.png" alt="IAX · Inteligência Artificial Experience" width={1000} height={460} decoding="async" />
    </div>
  );
}

export function Avatar({ name, small = false, alt = false, square = false }: { name: string; small?: boolean; alt?: boolean; square?: boolean }) {
  return <div className={`avatar ${small ? 'small' : ''} ${alt ? 'alt' : ''} ${square ? 'square' : ''}`}>{initials(name)}</div>;
}

export function Channel({ channel }: { channel: string }) {
  return channel === 'Instagram' ? <Instagram className="channel-icon instagram" /> : <MessageCircle className="channel-icon" />;
}

export function StageTag({ stage }: { stage: number }) {
  return <span className={`stage-tag ${stage === 7 ? 'success' : ''}`}>{stages[stage]}</span>;
}

export function Icp({ criteria }: { criteria: unknown }) {
  const score = icpScore(criteria);
  return (
    <>
      <div className="icp-line">
        <span className={`icp-label ${score < 70 ? 'low' : ''}`}>
          <ShieldCheck size={12} />
          {icpLabel(score)}
        </span>
        <span className="text-muted-foreground">
          ICP <strong className="text-foreground">{score}</strong> / 100
        </span>
      </div>
      <div className="icp-bar">
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className={i < score / 20 ? 'filled' : ''} />
        ))}
      </div>
    </>
  );
}

type Area = ShellArea;

const subtitles: Record<Area, string> = {
  Inbox: '',
  CRM: '',
  Funil: 'Arraste cada oportunidade para a etapa certa.',
  Agenda: 'Seu próximo passo começa aqui.',
  Chamados: 'Chamados abertos pelo FindFlow, Pulse e demais sistemas da IAX.',
  'API de chamados': 'Como os sistemas da IAX abrem e acompanham chamados aqui.',
  Usuários: 'Cadastre a equipe e defina o nível de acesso de cada pessoa.',
  Relatórios: 'Funil de vendas, agenda e chamados por período e responsável.',
  'IAX Guardian': 'Eventos de segurança e proteção do login com o IAX Guardian.',
  Integrações: 'Conecte os canais onde seus clientes já estão.',
};

export function Shell({ area, children, onNew, newLabel }: { area: Area; children: ReactNode; onNew: () => void; newLabel?: string }) {
  const { user, demo, leads, profiles, role } = useSales();
  const { unread: ticketUnread } = useTicketNotices();
  const [menuOpen, setMenuOpen] = useState(false);
  const profile = profiles.find((p) => p.id === user?.id);
  const name = profile?.name ?? 'Camila Andrade';
  const unread = leads.reduce((sum, l) => sum + l.unread, 0);
  const pending = leads.filter((l) => l.next_at && new Date(l.next_at).getTime() < Date.now()).length;
  const close = () => setMenuOpen(false);
  const link = (target: Area) => `side-link ${area === target ? 'active' : ''}`;
  const can = (target: Area) => canAccess(role, target);
  const sales = can('Inbox');
  const support = can('Chamados');

  // Área fora do nível do usuário: leva para a tela inicial do nível dele.
  if (!can(area)) return <Navigate to={homeFor(role)} replace />;

  return (
    <div className={`app-shell side-shell ${menuOpen ? 'menu-open' : ''}`}>
      <aside className="sidebar" aria-label="Menu lateral">
        <Link to={homeFor(role)} className="sidebar-brand" aria-label="Ir para a tela inicial" onClick={close}>
          <Brand light />
        </Link>
        <nav className="sidebar-nav" aria-label="Menu principal">
          {sales && <>
          <span className="side-group">Vendas</span>
          <Link to="/inbox" search={{}} className={link('Inbox')} onClick={close}>
            <MessagesSquare size={18} /><span>Conversas</span>{unread > 0 && <span className="side-badge">{unread}</span>}
          </Link>
          <Link to="/crm" className={link('CRM')} onClick={close}>
            <Users size={18} /><span>CRM</span>
          </Link>
          <Link to="/funil" className={link('Funil')} onClick={close}>
            <Columns3 size={18} /><span>Funil</span>
          </Link>
          <Link to="/agenda" className={link('Agenda')} onClick={close}>
            <CalendarDays size={18} /><span>Agenda</span>{pending > 0 && <span className="side-badge">{pending}</span>}
          </Link>
          </>}
          {support && <>
          <span className="side-group">Suporte</span>
          <Link to="/chamados" search={{}} className={link('Chamados')} onClick={close}>
            <LifeBuoy size={18} /><span>Chamados</span>{ticketUnread > 0 && <span className="side-badge">{ticketUnread > 99 ? '99+' : ticketUnread}</span>}
          </Link>
          <Link to="/api-chamados" className={link('API de chamados')} onClick={close}>
            <BookOpen size={18} /><span>API de chamados</span>
          </Link>
          </>}
          {sales && <>
          <span className="side-group">Canais</span>
          <Link to="/integracoes" className={link('Integrações')} onClick={close}>
            <Plug size={18} /><span>Integrações</span>
          </Link>
          </>}
          <span className="side-group">Análise</span>
          <Link to="/relatorios" search={{}} className={link('Relatórios')} onClick={close}>
            <BarChart3 size={18} /><span>Relatórios</span>
          </Link>
          {can('Usuários') && <>
          <span className="side-group">Administração</span>
          <Link to="/usuarios" className={link('Usuários')} onClick={close}>
            <UserCog size={18} /><span>Usuários</span>
          </Link>
          <Link to="/guardian" className={link('IAX Guardian')} onClick={close}>
            <ShieldCheck size={18} /><span>IAX Guardian</span>
          </Link>
          </>}
        </nav>
        <div className="sidebar-foot">
          <Avatar name={name} small />
          <div className="sidebar-user">
            <b>{name}</b>
            <small>{demo ? 'Demonstração' : roleLabel[role]}</small>
          </div>
          {demo ? (
            <Link to="/auth" className="top-icon" title="Entrar na sua conta">
              <LogIn size={18} />
            </Link>
          ) : (
            <button type="button" className="top-icon" title="Sair da conta" onClick={() => supabase.auth.signOut()}>
              <LogOut size={18} />
            </button>
          )}
        </div>
      </aside>
      <button type="button" className="sidebar-scrim" aria-label="Fechar menu" onClick={close} />
      <div className="app-main">
        <header className="topbar">
          <button type="button" className="top-icon menu-toggle" aria-label="Abrir menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}>
            <Menu size={20} />
          </button>
          <strong className="topbar-title">{area === 'Inbox' ? 'Conversas' : area}</strong>
          <div className="topbar-right">
            {demo && (
              <Link to="/auth" className="demo-pill">
                Demonstração
              </Link>
            )}
            <Button size="sm" className="topbar-new" onClick={onNew}>
              <Plus size={15} />
              <span className="top-text">{newLabel ?? (area === 'Agenda' ? 'Nova atividade' : 'Novo lead')}</span>
            </Button>
            {sales && (
            <Link to="/agenda" className="top-icon" title="Ações atrasadas">
              <AlarmClock size={19} />
              {pending > 0 && <span className="top-badge">{pending}</span>}
            </Link>
            )}
            {support && <TicketNotificationBell />}
          </div>
        </header>
        <main className="workspace">
          {subtitles[area] && (
            <div className="page-header">
              <div>
                <h1>{area}</h1>
                <p>{subtitles[area]}</p>
              </div>
              <span className="page-date">{new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })}</span>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}

export function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`field ${className}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}
