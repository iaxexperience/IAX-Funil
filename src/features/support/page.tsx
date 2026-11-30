import { useEffect, useMemo, useRef, useState } from "react";
import { getRouteApi } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  RefreshCw,
  Sparkles,
  Building2,
  Lock,
  Mail,
  Phone,
  Search,
  Send,
  Ticket as TicketIcon,
  User,
  AlertTriangle,
  Inbox,
  Paperclip,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useSales } from "@/features/sales/data";
import { Shell } from "@/features/sales/shared";
import { useTicketNotices } from "./data";
import { demoEvents, demoTickets } from "./demo";
import { TriageDialog } from "./triage-panel";
import { webhookPush } from "./webhooks";
import { teamAttach, ticketAttachments, type TicketAttachment } from "./attachments";
import { AttachmentList, fileSize } from "./attachment-list";

/** Alerta para o suporte quando o cliente aprovou em partes ou rejeitou (enquanto o chamado não for resolvido de novo). */
function reopenedAlert(t: Ticket) {
  const r = ((t.metadata ?? {}) as { avaliacao?: { resultado?: string } }).avaliacao?.resultado;
  if (t.status === "fechado") return r === "aprovado" ? "Aprovado ✓" : "";
  return "";
}
import { ChannelBadge, LeoContext, NewTicketDialog } from "./new-ticket";
import {
  knownSystems,
  priorityLabel,
  statusLabel,
  ticketPriorities,
  ticketStatuses,
  type Ticket,
  type TicketEvent,
  type TicketPriority,
  type TicketStatus,
} from "./model";

export type SupportSearch = {
  ticket?: string;
  system?: string;
  status?: string;
  priority?: string;
  q?: string;
};

const routeApi = getRouteApi("/chamados");
const systemName = (s: string) => knownSystems.find((k) => k.system === s)?.name ?? s;
const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
const openStatuses: TicketStatus[] = ["aberto", "em_andamento", "aguardando_cliente", "parcial", "reprovado"];

function isMissingTable(error: unknown) {
  const e = error as { code?: string; message?: string } | null;
  return (
    e?.code === "PGRST205" ||
    e?.code === "42P01" ||
    /could not find the table|does not exist/i.test(e?.message ?? "")
  );
}

export function SupportPage() {
  const { demo, user, profiles, role } = useSales();
  const canAssign = role === 'admin' || role === 'support';
  const search = routeApi.useSearch();
  const navigate = routeApi.useNavigate();
  const queryClient = useQueryClient();
  const { markRead } = useTicketNotices();
  const [demoState, setDemoState] = useState({ tickets: demoTickets, events: demoEvents });
  const [triageOpen, setTriageOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);

  const ticketsQuery = useQuery({
    queryKey: ["support-tickets", user?.id],
    enabled: !demo,
    refetchInterval: 5_000,
    queryFn: async () => {
      const result = await supabase
        .from("tickets")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (result.error) throw result.error;
      return result.data as unknown as Ticket[];
    },
  });
  const liveTickets = ticketsQuery.data;
  const tickets = useMemo(
    () => (demo ? demoState.tickets : (liveTickets ?? [])),
    [demo, demoState.tickets, liveTickets],
  );
  const selected = tickets.find((t) => t.id === search.ticket) ?? null;

  const eventsQuery = useQuery({
    queryKey: ["support-events", selected?.id],
    enabled: !demo && Boolean(selected), refetchInterval: 5_000,
    queryFn: async () => {
      const result = await supabase
        .from("ticket_events")
        .select("*")
        .eq("ticket_id", selected!.id)
        .order("sequence");
      if (result.error) throw result.error;
      return result.data as unknown as TicketEvent[];
    },
  });
  const events = demo
    ? demoState.events.filter((e) => e.ticket_id === selected?.id)
    : (eventsQuery.data ?? []);

  const attachmentsQuery = useQuery({
    queryKey: ["support-attachments", selected?.id],
    enabled: !demo && Boolean(selected),
    refetchInterval: 30_000, // renova os links temporários
    queryFn: () => ticketAttachments({ data: { ticketId: selected!.id } }),
    retry: false,
  });
  const attachments = demo ? [] : (attachmentsQuery.data ?? []);

  // Tempo real: o Supabase avisa na hora quando um chamado ou mensagem chega/muda.
  // (A consulta a cada 5 s continua como reserva caso o tempo real esteja desligado.)
  useEffect(() => {
    if (demo || !user) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ["support-tickets"] });
        void queryClient.invalidateQueries({ queryKey: ["support-events"] });
        void queryClient.invalidateQueries({ queryKey: ["support-attachments"] });
      }, 150);
    };
    const channel = supabase
      .channel("chamados-ao-vivo")
      .on("postgres_changes", { event: "*", schema: "public", table: "tickets" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "ticket_events" }, refresh)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ticket_attachments" }, refresh)
      .subscribe();
    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [demo, user, queryClient]);

  useEffect(() => {
    if (selected && !demo) void markRead(selected.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id, demo]);

  const setSearch = (patch: { [K in keyof SupportSearch]?: string | undefined }) =>
    void navigate({
      search: (prev) => {
        const next: Record<string, string | undefined> = { ...prev, ...patch };
        for (const k of Object.keys(next)) if (!next[k]) delete next[k];
        return next as SupportSearch;
      },
      replace: true,
    });

  const filtered = useMemo(() => {
    const q = (search.q ?? "").toLowerCase();
    return tickets.filter((t) => {
      if (search.system && t.system !== search.system) return false;
      if (search.priority && t.priority !== search.priority) return false;
      if (
        search.status === "abertos"
          ? !openStatuses.includes(t.status)
          : search.status && t.status !== search.status
      )
        return false;
      if (
        q &&
        !`#${t.number} ${t.title} ${t.requester_name} ${t.requester_company} ${t.external_ref ?? ""}`
          .toLowerCase()
          .includes(q)
      )
        return false;
      return true;
    });
  }, [tickets, search.q, search.system, search.status, search.priority]);

  const counts = useMemo(
    () => ({
      abertos: tickets.filter((t) => t.status === "aberto").length,
      andamento: tickets.filter((t) => t.status === "em_andamento").length,
      aguardando: tickets.filter((t) => t.status === "aguardando_cliente").length,
      reprovados: tickets.filter((t) => t.status === "reprovado" || t.status === "parcial").length,
      urgentes: tickets.filter((t) => t.priority === "urgente" && openStatuses.includes(t.status))
        .length,
    }),
    [tickets],
  );

  const systems = useMemo(
    () => [...new Set([...knownSystems.map((k) => k.system), ...tickets.map((t) => t.system)])],
    [tickets],
  );
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["support-tickets"] });
    await queryClient.invalidateQueries({ queryKey: ["support-events"] });
  };

  async function updateTicket(
    t: Ticket,
    patch: Partial<Pick<Ticket, "status" | "priority" | "assigned_to">>,
  ) {
    if (demo) {
      setDemoState((d) => ({
        tickets: d.tickets.map((x) =>
          x.id === t.id ? { ...x, ...patch, updated_at: new Date().toISOString() } : x,
        ),
        events:
          patch.status && patch.status !== t.status
            ? [
                ...d.events,
                {
                  id: crypto.randomUUID(),
                  sequence: Date.now(),
                  ticket_id: t.id,
                  kind: "status",
                  author_type: "equipe",
                  author_id: "demo-1",
                  author_name: "Camila Andrade",
                  body: "",
                  is_public: true,
                  from_status: t.status,
                  to_status: patch.status,
                  created_at: new Date().toISOString(),
                },
              ]
            : d.events,
      }));
      return;
    }
    const result = await supabase.from("tickets").update(patch).eq("id", t.id);
    if (result.error) {
      toast.error("Não foi possível atualizar o chamado.");
      return;
    }
    if (patch.status && patch.status !== t.status) pushToSystem(t);
    await refresh();
  }

  /** Entrega na hora a resposta/status para o sistema que abriu o chamado (webhook). Nunca trava a tela. */
  function pushToSystem(t: Ticket) {
    void webhookPush({ data: { ticketId: t.id } })
      .then((r) => {
        if (r.error) toast.warning(`Não chegou em ${t.system} agora: ${r.error}. Será reenviado na próxima atualização.`);
      })
      .catch(() => undefined);
  }

  async function reply(t: Ticket, body: string, isPublic: boolean, files: File[] = []) {
    if (demo) {
      setDemoState((d) => ({
        ...d,
        events: [
          ...d.events,
          {
            id: crypto.randomUUID(),
            sequence: Date.now(),
            ticket_id: t.id,
            kind: "mensagem",
            author_type: "equipe",
            author_id: "demo-1",
            author_name: "Camila Andrade",
            body,
            is_public: isPublic,
            from_status: null,
            to_status: null,
            created_at: new Date().toISOString(),
          },
        ],
      }));
      toast("Resposta registrada na demonstração. Entre para responder chamados reais.");
      return true;
    }
    if (!user) return false;
    const name = profiles.find((p) => p.id === user.id)?.name ?? "";
    const result = await supabase
      .from("ticket_events")
      .insert({
        ticket_id: t.id,
        kind: "mensagem",
        author_type: "equipe",
        author_id: user.id,
        author_name: name,
        body: body || `📎 ${files.length} anexo${files.length === 1 ? "" : "s"}`,
        is_public: isPublic,
      })
      .select("id")
      .single();
    if (result.error) {
      toast.error("Não foi possível enviar a resposta.");
      return false;
    }
    // Anexos ANTES de avisar o sistema de origem, para o webhook já levar os arquivos.
    if (files.length) {
      const form = new FormData();
      form.append("ticketId", t.id);
      form.append("eventId", result.data.id);
      for (const f of files) form.append("file", f, f.name);
      try {
        const up = await teamAttach({ data: form });
        if (!up.ok) toast.error(`Resposta enviada, mas os anexos falharam: ${up.error}`);
      } catch {
        toast.error("Resposta enviada, mas os anexos falharam. Tente anexar de novo.");
      }
      void queryClient.invalidateQueries({ queryKey: ["support-attachments"] });
    }
    if (isPublic && t.status === "aberto") await updateTicket(t, { status: "em_andamento" });
    else {
      if (isPublic) pushToSystem(t);
      await refresh();
    }
    return true;
  }

  const missing = !demo && isMissingTable(ticketsQuery.error);

  return (
    <Shell area="Chamados" onNew={() => setNewOpen(true)} newLabel="Novo chamado">
      <div className="ch-page">
        <div className="ch-toolbar">
          {!demo && (
            <button type="button" className={`ch-live ${ticketsQuery.isFetching ? "busy" : ""} ${ticketsQuery.isError ? "off" : ""}`} title="Atualizar agora" onClick={() => void refresh()}>
              <span className="ch-live-dot" />
              {ticketsQuery.isError ? "Sem conexão" : "Ao vivo"}
              {ticketsQuery.dataUpdatedAt > 0 && <small>· atualizado às {new Date(ticketsQuery.dataUpdatedAt).toLocaleTimeString("pt-BR")}</small>}
              <RefreshCw size={13} />
            </button>
          )}
          <Button size="sm" variant="outline" onClick={() => setTriageOpen(true)}>
            <Sparkles size={14} />
            Triagem com IA
          </Button>
          <Button size="sm" onClick={() => setNewOpen(true)}>
            <TicketIcon size={14} />
            Novo chamado manual
          </Button>
        </div>
        <div className="ch-stats">
          <button
            type="button"
            className={search.status === "aberto" ? "active" : ""}
            onClick={() => setSearch({ status: search.status === "aberto" ? undefined : "aberto" })}
          >
            <strong>{counts.abertos}</strong>
            <span>Novos</span>
          </button>
          <button
            type="button"
            className={search.status === "em_andamento" ? "active" : ""}
            onClick={() =>
              setSearch({ status: search.status === "em_andamento" ? undefined : "em_andamento" })
            }
          >
            <strong>{counts.andamento}</strong>
            <span>Em andamento</span>
          </button>
          <button
            type="button"
            className={search.status === "aguardando_cliente" ? "active" : ""}
            onClick={() =>
              setSearch({
                status: search.status === "aguardando_cliente" ? undefined : "aguardando_cliente",
              })
            }
          >
            <strong>{counts.aguardando}</strong>
            <span>Aguardando cliente</span>
          </button>
          <button
            type="button"
            className={`urgent ${search.status === "reprovado" || search.status === "parcial" ? "active" : ""}`}
            title="Clique de novo para alternar entre Reprovados e Parcialmente resolvidos"
            onClick={() =>
              setSearch({
                status: search.status === "reprovado" ? "parcial" : search.status === "parcial" ? undefined : "reprovado",
              })
            }
          >
            <strong>{counts.reprovados}</strong>
            <span>{search.status === "parcial" ? "Parcialmente resolvidos" : "Reprovados / parciais"}</span>
          </button>
          <button
            type="button"
            className={`urgent ${search.priority === "urgente" ? "active" : ""}`}
            onClick={() =>
              setSearch({
                priority: search.priority === "urgente" ? undefined : "urgente",
                status: search.priority === "urgente" ? undefined : "abertos",
              })
            }
          >
            <strong>{counts.urgentes}</strong>
            <span>Urgentes em aberto</span>
          </button>
        </div>

        <div className={`ch-grid ${selected ? "has-detail" : ""}`}>
          <section className="ch-list" aria-label="Lista de chamados">
            <div className="ch-filters">
              <label className="ch-search">
                <Search size={15} />
                <input
                  value={search.q ?? ""}
                  placeholder="Buscar por número, título ou solicitante"
                  onChange={(e) => setSearch({ q: e.target.value || undefined })}
                />
              </label>
              <select
                aria-label="Sistema"
                value={search.system ?? ""}
                onChange={(e) => setSearch({ system: e.target.value || undefined })}
              >
                <option value="">Todos os sistemas</option>
                {systems.map((s) => (
                  <option key={s} value={s}>
                    {systemName(s)}
                  </option>
                ))}
              </select>
              <select
                aria-label="Status"
                value={search.status ?? ""}
                onChange={(e) => setSearch({ status: e.target.value || undefined })}
              >
                <option value="">Todos os status</option>
                <option value="abertos">Em aberto</option>
                {ticketStatuses.map((s) => (
                  <option key={s} value={s}>
                    {statusLabel[s]}
                  </option>
                ))}
              </select>
              <select
                aria-label="Prioridade"
                value={search.priority ?? ""}
                onChange={(e) => setSearch({ priority: e.target.value || undefined })}
              >
                <option value="">Todas as prioridades</option>
                {ticketPriorities.map((p) => (
                  <option key={p} value={p}>
                    {priorityLabel[p]}
                  </option>
                ))}
              </select>
            </div>

            {missing ? (
              <div className="ch-empty">
                <AlertTriangle />
                <strong>Tabelas de chamados ainda não criadas</strong>
                <p>
                  Aplique a migração de chamados no banco do projeto (peça ao Lovable para aplicar
                  as migrações pendentes) e recarregue a página.
                </p>
              </div>
            ) : ticketsQuery.isError && !demo ? (
              <div className="ch-empty">
                <AlertTriangle />
                <strong>Não foi possível carregar os chamados</strong>
                <p>Verifique sua conexão e tente novamente.</p>
                <Button size="sm" variant="outline" onClick={() => void ticketsQuery.refetch()}>
                  Tentar de novo
                </Button>
              </div>
            ) : ticketsQuery.isLoading && !demo ? (
              <div className="ch-empty">
                <p>Carregando chamados…</p>
              </div>
            ) : !filtered.length ? (
              <div className="ch-empty">
                <Inbox />
                <strong>
                  {tickets.length ? "Nenhum chamado com esses filtros" : "Nenhum chamado recebido"}
                </strong>
                <p>
                  {tickets.length
                    ? "Ajuste os filtros para ver outros chamados."
                    : "Os sistemas autorizados abrem chamados pela API em Integrações."}
                </p>
              </div>
            ) : (
              <ul className="ch-items">
                {filtered.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      className={`ch-item ${t.id === selected?.id ? "active" : ""}`}
                      onClick={() => setSearch({ ticket: t.id })}
                    >
                      <span className="ch-item-top">
                        <b>#{t.number}</b>
                        <span className="ch-system">{systemName(t.system)}</span>
                        <time>{when(t.created_at)}</time>
                      </span>
                      <strong className="ch-item-title">{t.title}</strong>
                      <span className="ch-item-meta">
                        <span className={`ch-status ${t.status}`}>{statusLabel[t.status]}</span>
                        <ChannelBadge metadata={t.metadata} />
                        {reopenedAlert(t) && (
                          <span className="ch-alert-chip ok" title="O cliente aprovou a solução">
                            {reopenedAlert(t)}
                          </span>
                        )}
                        <span
                          className={`ch-prio ${t.priority === "média" ? "media" : t.priority}`}
                        >
                          {priorityLabel[t.priority]}
                        </span>
                        <span className="ch-requester">
                          {t.requester_company || t.requester_name}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {selected ? (
            <TicketDetail
              key={selected.id}
              ticket={selected}
              events={events}
              attachments={attachments}
              loading={!demo && eventsQuery.isLoading}
              admin={canAssign}
              profiles={profiles}
              onBack={() => setSearch({ ticket: undefined })}
              onUpdate={(patch) => updateTicket(selected, patch)}
              onReply={(body, pub, files) => reply(selected, body, pub, files)}
            />
          ) : (
            <section className="ch-detail ch-placeholder">
              <TicketIcon />
              <p>Selecione um chamado para ver o histórico e responder.</p>
            </section>
          )}
        </div>
      </div>
      {triageOpen && <TriageDialog open onClose={() => setTriageOpen(false)} />}
      {newOpen && (
        <NewTicketDialog
          open
          onClose={() => setNewOpen(false)}
          onCreated={(created) => {
            if ("title" in created) setDemoState((d) => ({ ...d, tickets: [created, ...d.tickets] }));
            else void refresh();
            setSearch({ ticket: created.id, status: undefined, priority: undefined, system: undefined, q: undefined });
          }}
        />
      )}
    </Shell>
  );
}

function TicketDetail({
  ticket: t,
  events,
  attachments,
  loading,
  admin,
  profiles,
  onBack,
  onUpdate,
  onReply,
}: {
  ticket: Ticket;
  events: TicketEvent[];
  attachments: TicketAttachment[];
  loading: boolean;
  admin: boolean;
  profiles: { id: string; name: string }[];
  onBack: () => void;
  onUpdate: (patch: Partial<Pick<Ticket, "status" | "priority" | "assigned_to">>) => Promise<void>;
  onReply: (body: string, isPublic: boolean, files: File[]) => Promise<boolean>;
}) {
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [sending, setSending] = useState(false);
  const [triage, setTriage] = useState(false);
  const closed = t.status === "fechado";
  const owner = profiles.find((p) => p.id === t.assigned_to)?.name;
  const evaluation = ((t.metadata ?? {}) as { avaliacao?: { resultado?: string; comentario?: string } }).avaliacao;
  const autoCloseAt = t.status === "resolvido" && t.resolved_at ? new Date(new Date(t.resolved_at).getTime() + 24 * 3_600_000) : null;
  const closedReason =
    evaluation?.resultado === "aprovado"
      ? "Cliente aprovou a solução. Chamado encerrado e chat trancado."
      : evaluation?.resultado === "sem_resposta"
        ? "Encerrado automaticamente: o cliente não respondeu em 24 horas. Chat trancado."
        : "Chamado fechado. Chat trancado.";

  const [files, setFiles] = useState<File[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list);
    const tooBig = incoming.filter((f) => f.size > 10 * 1024 * 1024);
    if (tooBig.length) toast.error(`Acima de 10 MB: ${tooBig.map((f) => f.name).join(", ")}`);
    setFiles((cur) => {
      const next = [...cur, ...incoming.filter((f) => f.size <= 10 * 1024 * 1024)];
      if (next.length > 10) toast.error("No máximo 10 anexos por resposta.");
      return next.slice(0, 10);
    });
  }

  async function submit() {
    const text = body.trim();
    if (!text && !files.length) return;
    setSending(true);
    const ok = await onReply(text, !internal, files);
    setSending(false);
    if (ok) {
      setBody("");
      setFiles([]);
    }
  }

  return (
    <section className="ch-detail" aria-label={`Chamado ${t.number}`}>
      <header className="ch-detail-head">
        <button type="button" className="ch-back" onClick={onBack} aria-label="Voltar para a lista">
          <ArrowLeft size={18} />
        </button>
        <div className="min-w-0">
          <small>
            #{t.number} · {systemName(t.system)}
            {t.external_ref ? ` · ref. ${t.external_ref}` : ""}
          </small>
          <h2>{t.title}</h2>
        </div>
        <Button size="sm" variant="outline" className="ch-ai-btn" onClick={() => setTriage(true)}>
          <Sparkles size={14} />
          Triagem IA
        </Button>
      </header>

      <div className="ch-controls">
        <label>
          <span>Status</span>
          <select
            value={t.status}
            onChange={(e) => void onUpdate({ status: e.target.value as TicketStatus })}
          >
            {ticketStatuses.map((s) => (
              <option key={s} value={s}>
                {statusLabel[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Prioridade</span>
          <select
            value={t.priority}
            onChange={(e) => void onUpdate({ priority: e.target.value as TicketPriority })}
          >
            {ticketPriorities.map((p) => (
              <option key={p} value={p}>
                {priorityLabel[p]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Responsável</span>
          {admin ? (
            <select
              value={t.assigned_to ?? ""}
              onChange={(e) => void onUpdate({ assigned_to: e.target.value || null })}
            >
              <option value="">Sem responsável</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name || "Sem nome"}
                </option>
              ))}
            </select>
          ) : (
            <b>{owner ?? "Sem responsável"}</b>
          )}
        </label>
      </div>

      <dl className="ch-requester-card">
        <div>
          <dt>
            <User size={14} />
            Solicitante
          </dt>
          <dd>{t.requester_name || "—"}</dd>
        </div>
        <div>
          <dt>
            <Building2 size={14} />
            Empresa
          </dt>
          <dd>{t.requester_company || "—"}</dd>
        </div>
        {t.requester_email && (
          <div>
            <dt>
              <Mail size={14} />
              E-mail
            </dt>
            <dd>
              <a href={`mailto:${t.requester_email}`}>{t.requester_email}</a>
            </dd>
          </div>
        )}
        {t.requester_phone && (
          <div>
            <dt>
              <Phone size={14} />
              Telefone
            </dt>
            <dd>{t.requester_phone}</dd>
          </div>
        )}
      </dl>

      <LeoContext metadata={t.metadata} />

      <ol className="ch-timeline">
        {loading && <li className="ch-event note">Carregando histórico…</li>}
        {events.map((e) =>
          e.kind === "status" || e.kind === "atribuicao" ? (
            <li key={e.id} className="ch-event change">
              {e.kind === "status" ? (
                <>
                  Status: {statusLabel[e.from_status as TicketStatus] ?? e.from_status} →{" "}
                  <b>{statusLabel[e.to_status as TicketStatus] ?? e.to_status}</b>
                </>
              ) : (
                e.body || "Responsável atualizado"
              )}
              <time>{when(e.created_at)}</time>
            </li>
          ) : (
            <li key={e.id} className={`ch-event ${e.author_type} ${e.is_public ? "" : "private"}`}>
              <div className="ch-event-head">
                <b>
                  {e.author_name ||
                    (e.author_type === "sistema" ? systemName(t.system) : "Equipe IAX")}
                </b>
                {e.kind === "criado" && <span className="ch-tag">Abertura</span>}
                {!e.is_public && (
                  <span className="ch-tag private">
                    <Lock size={11} />
                    Nota interna
                  </span>
                )}
                <time>{when(e.created_at)}</time>
              </div>
              <p>{e.body || <i>Sem descrição.</i>}</p>
              <AttachmentList items={attachments.filter((a) => a.event_id === e.id)} />
            </li>
          ),
        )}
        {(() => {
          const known = new Set(events.map((e) => e.id));
          const loose = attachments.filter((a) => !a.event_id || !known.has(a.event_id));
          return loose.length ? (
            <li className="ch-event sistema">
              <div className="ch-event-head">
                <b>Anexos</b>
              </div>
              <AttachmentList items={loose} />
            </li>
          ) : null;
        })()}
      </ol>

      <form
        className="ch-reply"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {closed ? (
          <p className="ch-closed">{closedReason} Para responder, reabra mudando o status.</p>
        ) : (
          <>
            {autoCloseAt && (
              <p className="ch-approval">
                Aguardando aprovação do cliente em {t.system}. Se ele aprovar, o chamado fecha; se não aprovar, volta para Em andamento. Sem resposta,
                fecha sozinho em {autoCloseAt.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}.
              </p>
            )}
            {(t.status === "parcial" || t.status === "reprovado") && (evaluation?.resultado === "parcial" || evaluation?.resultado === "rejeitado") && (
              <p className="ch-approval alert" role="alert">
                {evaluation.resultado === "parcial" ? "⚠️ Cliente aprovou EM PARTES" : "❌ Cliente REJEITOU a solução"}
                {evaluation.comentario ? `: "${evaluation.comentario}"` : "."} O chamado foi reaberto automaticamente: responda o cliente.
              </p>
            )}
            <textarea
              value={body}
              maxLength={10_000}
              rows={3}
              placeholder={
                internal
                  ? "Nota interna (só a equipe IAX vê)…"
                  : `Responder para ${systemName(t.system)}…`
              }
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void submit();
              }}
              onPaste={(e) => {
                // Colar um print (Ctrl+V) já anexa a imagem.
                const pasted = Array.from(e.clipboardData.files);
                if (pasted.length) {
                  e.preventDefault();
                  addFiles(pasted.map((f, i) => (f.name && f.name !== "image.png" ? f : new File([f], `print-${Date.now()}-${i + 1}.png`, { type: f.type || "image/png" }))));
                }
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                if (e.dataTransfer.files.length) {
                  e.preventDefault();
                  addFiles(e.dataTransfer.files);
                }
              }}
            />
            {files.length > 0 && (
              <ul className="ch-pending-files">
                {files.map((f, i) => (
                  <li key={`${f.name}-${i}`}>
                    <Paperclip size={13} />
                    <span>{f.name}</span>
                    <small>{fileSize(f.size)}</small>
                    <button type="button" aria-label={`Remover ${f.name}`} onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))}>
                      <X size={13} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="ch-reply-bar">
              <input
                ref={fileInput}
                type="file"
                multiple
                hidden
                onChange={(e) => {
                  if (e.target.files) addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
              <Button type="button" size="sm" variant="ghost" onClick={() => fileInput.current?.click()} title="Anexar imagens ou arquivos (ou cole um print com Ctrl+V)">
                <Paperclip size={14} />
                Anexar
              </Button>
              <label className="ch-internal">
                <input
                  type="checkbox"
                  checked={internal}
                  onChange={(e) => setInternal(e.target.checked)}
                />
                <Lock size={13} />
                Nota interna
              </label>
              <Button type="submit" size="sm" disabled={sending || (!body.trim() && !files.length)}>
                <Send size={14} />
                {sending ? "Enviando…" : internal ? "Salvar nota" : "Responder"}
              </Button>
            </div>
          </>
        )}
      </form>
      {triage && (
        <TriageDialog
          open
          ticket={t}
          onClose={() => setTriage(false)}
          onApply={({ priority, response }) => {
            if (priority !== t.priority) void onUpdate({ priority });
            if (!closed) {
              setInternal(false);
              setBody(response);
            }
            toast.success("Prioridade aplicada. Revise a resposta e envie.");
          }}
        />
      )}
    </section>
  );
}
