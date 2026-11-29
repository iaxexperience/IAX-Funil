import { useMemo } from 'react';
import { getRouteApi } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Columns3, Download, LifeBuoy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { useSales } from '@/features/sales/data';
import { Shell } from '@/features/sales/shared';
import { guardianTrack } from '@/features/guardian/guardian';
import { stages } from '@/features/sales/model';
import { demoTickets } from '@/features/support/demo';
import { priorityLabel, statusLabel, ticketOrigin, channelLabel, type Ticket } from '@/features/support/model';
import { canAccess } from '@/features/users/roles';
import { DayColumns, HBars, Panel, SimpleTable, StatTile } from './charts';
import { agendaReport, downloadCsv, fmtDuration, fmtPct, funnelReport, periodStart, periods, ticketsReport, toCsv, type PeriodId } from './metrics';

export type ReportsSearch = { aba?: string; periodo?: string; responsavel?: string };
const routeApi = getRouteApi('/relatorios');

const tabs = [
  { id: 'funil', label: 'Funil de vendas', icon: Columns3, area: 'Funil' },
  { id: 'agenda', label: 'Agenda', icon: CalendarDays, area: 'Agenda' },
  { id: 'chamados', label: 'Chamados', icon: LifeBuoy, area: 'Chamados' },
] as const;
type TabId = (typeof tabs)[number]['id'];

const dateBr = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR') : '');
const stamp = () => new Date().toLocaleDateString('sv-SE');

export function ReportsPage() {
  const { demo, role, leads, activities, profiles, user } = useSales();
  const search = routeApi.useSearch();
  const navigate = routeApi.useNavigate();
  const allowed = tabs.filter((t) => canAccess(role, t.area));
  const tab: TabId = (allowed.find((t) => t.id === search.aba) ?? allowed[0] ?? tabs[0]).id;
  const period = (periods.some((p) => p.id === search.periodo) ? search.periodo : '30') as PeriodId;
  const owner = search.responsavel || undefined;
  const start = useMemo(() => periodStart(period), [period]);
  const set = (patch: { [K in keyof ReportsSearch]?: string | undefined }) =>
    void navigate({
      search: (prev) => {
        const next: Record<string, string | undefined> = { ...prev, ...patch };
        for (const k of Object.keys(next)) if (!next[k]) delete next[k];
        return next as ReportsSearch;
      },
      replace: true,
    });

  const ticketsQuery = useQuery({
    queryKey: ['support-tickets', user?.id, 'reports'],
    enabled: !demo && tab === 'chamados',
    queryFn: async () => {
      const r = await supabase.from('tickets').select('*').order('created_at', { ascending: false }).limit(5000);
      if (r.error) throw r.error;
      return r.data as unknown as Ticket[];
    },
  });
  const tickets = demo ? demoTickets : (ticketsQuery.data ?? []);

  return (
    <Shell area="Relatórios" onNew={() => exportCurrent()} newLabel="Exportar CSV">
      <div className="rp-page">
        <div className="rp-filters">
          <div className="rp-tabs" role="tablist">
            {allowed.map((t) => (
              <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => set({ aba: t.id })}>
                <t.icon size={15} />
                {t.label}
              </button>
            ))}
          </div>
          <div className="rp-periods" role="group" aria-label="Período">
            {periods.map((p) => (
              <button key={p.id} type="button" className={period === p.id ? 'on' : ''} onClick={() => set({ periodo: p.id === '30' ? undefined : p.id })}>
                {p.label}
              </button>
            ))}
          </div>
          <select aria-label="Responsável" value={owner ?? ''} onChange={(e) => set({ responsavel: e.target.value || undefined })}>
            <option value="">Todos os responsáveis</option>
            {profiles.map((p) => <option key={p.id} value={p.id}>{p.name || 'Sem nome'}</option>)}
          </select>
          <Button size="sm" variant="outline" onClick={() => exportCurrent()}><Download size={14} />CSV</Button>
        </div>

        {tab === 'funil' && renderFunnel()}
        {tab === 'agenda' && renderAgenda()}
        {tab === 'chamados' && renderTickets()}
      </div>
    </Shell>
  );

  function exportCurrent() {
    const name = (n: string) => `iax-${n}-${period}-${stamp()}.csv`;
    const ownerOf = (id: string | null) => profiles.find((p) => p.id === id)?.name ?? '';
    // IAX Guardian: registra a exportação (sem os dados, só o tipo e o período).
    if (!demo) void guardianTrack({ data: { event_type: 'report_exported', metadata: { relatorio: tab, periodo: period } } }).catch(() => undefined);
    if (tab === 'funil') {
      const r = funnelReport(leads, profiles, start, owner);
      downloadCsv(name('funil'), toCsv(['Empresa', 'Etapa', 'Origem', 'Canal', 'Responsável', 'Criado em', 'Próxima ação', 'Data da próxima ação'],
        r.rows.map((l) => [l.company, stages[l.stage] ?? l.stage, l.source, l.channel, ownerOf(l.owner_id), dateBr(l.created_at), l.next_action, dateBr(l.next_at)])));
    } else if (tab === 'agenda') {
      const r = agendaReport(activities, profiles, start, owner);
      const company = (id: string) => leads.find((l) => l.id === id)?.company ?? '';
      downloadCsv(name('agenda'), toCsv(['Data', 'Tipo', 'Título', 'Status', 'Lead', 'Responsável', 'Observação'],
        r.rows.map((a) => [dateBr(a.due_at), a.type, a.title, a.status, company(a.lead_id), ownerOf(a.owner_id), a.observation])));
    } else {
      const r = ticketsReport(tickets, profiles, start, owner);
      downloadCsv(name('chamados'), toCsv(['Número', 'Sistema', 'Origem', 'Título', 'Prioridade', 'Status', 'Solicitante', 'Empresa', 'Responsável', 'Aberto em', '1ª resposta', 'Resolvido em'],
        r.rows.map((t) => [t.number, t.system, channelLabel[ticketOrigin(t.metadata).channel], t.title, priorityLabel[t.priority], statusLabel[t.status], t.requester_name, t.requester_company, ownerOf(t.assigned_to), dateBr(t.created_at), dateBr(t.first_response_at), dateBr(t.resolved_at)])));
    }
  }

  function renderFunnel() {
    const r = funnelReport(leads, profiles, start, owner);
    return (
      <>
        <div className="rp-stats">
          <StatTile label="Leads no período" value={r.total.toLocaleString('pt-BR')} />
          <StatTile label="Em negociação" value={r.open.toLocaleString('pt-BR')} hint="Etapas de Novo lead até Negociação" />
          <StatTile label="Clientes ganhos" value={r.won.toLocaleString('pt-BR')} tone="good" />
          <StatTile label="Taxa de conversão" value={fmtPct(r.conversion)} hint="Ganhos ÷ leads do período" />
          <StatTile label="Nutrir / perdidos" value={r.lost.toLocaleString('pt-BR')} />
        </div>
        <div className="rp-grid">
          <Panel title="Funil: quantos chegaram a cada etapa" subtitle="Leads que alcançaram a etapa ou passaram dela (sem os perdidos)"><HBars rows={r.reached} total={r.total} /></Panel>
          <Panel title="Leads por etapa atual"><HBars rows={r.byStage} total={r.total} /></Panel>
          <Panel title="Leads por origem"><HBars rows={r.bySource} total={r.total} /></Panel>
          <Panel title="Leads por canal"><HBars rows={r.byChannel} total={r.total} /></Panel>
          <Panel title="Novos leads por dia" wide><DayColumns points={r.perDay} unit="leads" /></Panel>
          <Panel title="Desempenho por responsável" wide>
            <SimpleTable head={['Responsável', 'Leads', 'Ganhos', 'Conversão']} rows={r.byOwner.map((o) => [o.label, o.value, o.won, fmtPct(o.rate)])} />
          </Panel>
        </div>
      </>
    );
  }

  function renderAgenda() {
    const r = agendaReport(activities, profiles, start, owner);
    return (
      <>
        <div className="rp-stats">
          <StatTile label="Atividades no período" value={r.total.toLocaleString('pt-BR')} />
          <StatTile label="Concluídas" value={r.done.toLocaleString('pt-BR')} tone="good" />
          <StatTile label="Pendentes" value={r.pending.toLocaleString('pt-BR')} />
          <StatTile label="Atrasadas" value={r.overdue.toLocaleString('pt-BR')} tone={r.overdue ? 'bad' : undefined} />
          <StatTile label="Taxa de conclusão" value={fmtPct(r.completion)} />
        </div>
        <div className="rp-grid">
          <Panel title="Atividades por tipo"><HBars rows={r.byType} total={r.total} /></Panel>
          <Panel title="Atividades por situação"><HBars rows={r.byStatus} total={r.total} /></Panel>
          <Panel title="Atividades por dia" subtitle="Pela data agendada, até hoje" wide><DayColumns points={r.perDay} unit="atividades" /></Panel>
          <Panel title="Por responsável" wide>
            <SimpleTable head={['Responsável', 'Atividades', 'Concluídas', 'Atrasadas', 'Conclusão']} rows={r.byOwner.map((o) => [o.label, o.value, o.done, o.overdue, fmtPct(o.rate)])} />
          </Panel>
        </div>
      </>
    );
  }

  function renderTickets() {
    if (!demo && ticketsQuery.isLoading) return <p className="rp-empty">Carregando chamados…</p>;
    if (!demo && ticketsQuery.isError) return <p className="rp-empty">Não foi possível carregar os chamados.</p>;
    const r = ticketsReport(tickets, profiles, start, owner);
    return (
      <>
        <div className="rp-stats">
          <StatTile label="Chamados no período" value={r.total.toLocaleString('pt-BR')} />
          <StatTile label="Em aberto" value={r.open.toLocaleString('pt-BR')} hint={r.withoutResponse ? `${r.withoutResponse} sem resposta` : undefined} />
          <StatTile label="Urgentes em aberto" value={r.urgentOpen.toLocaleString('pt-BR')} tone={r.urgentOpen ? 'bad' : undefined} />
          <StatTile label="Resolvidos" value={r.resolved.toLocaleString('pt-BR')} hint={`${fmtPct(r.resolutionRate)} do período`} tone="good" />
          <StatTile label="1ª resposta (média)" value={fmtDuration(r.firstResponse)} />
          <StatTile label="Resolução (média)" value={fmtDuration(r.resolution)} />
        </div>
        <div className="rp-grid">
          <Panel title="Chamados por status"><HBars rows={r.byStatus} total={r.total} /></Panel>
          <Panel title="Chamados por prioridade"><HBars rows={r.byPriority} total={r.total} /></Panel>
          <Panel title="Chamados por sistema"><HBars rows={r.bySystem} total={r.total} /></Panel>
          <Panel title="Chamados por origem" subtitle="Leo (IA), manual ou integração"><HBars rows={r.byOrigin} total={r.total} /></Panel>
          <Panel title="Chamados abertos por dia" wide><DayColumns points={r.perDay} unit="chamados" /></Panel>
          <Panel title="Chamados por responsável" wide><HBars rows={r.byOwner} total={r.total} /></Panel>
        </div>
      </>
    );
  }
}
