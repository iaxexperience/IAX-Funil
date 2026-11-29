/* Chamados fictícios para o modo demonstração (sem login). */
import type { Ticket, TicketEvent } from "./model";

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

function ticket(
  n: number,
  system: string,
  title: string,
  description: string,
  priority: Ticket["priority"],
  status: Ticket["status"],
  requester: string,
  company: string,
  minutes: number,
): Ticket {
  return {
    id: `demo-ticket-${n}`,
    number: n,
    system,
    external_ref: `${system.toUpperCase()}-${n}`,
    title,
    description,
    category: "Suporte",
    priority,
    status,
    requester_name: requester,
    requester_email: "",
    requester_phone: "",
    requester_company: company,
    metadata: {},
    assigned_to: status === "aberto" ? null : "demo-1",
    first_response_at: status === "aberto" ? null : ago(minutes - 20),
    resolved_at: status === "resolvido" ? ago(minutes - 60) : null,
    created_at: ago(minutes),
    updated_at: ago(Math.max(minutes - 30, 1)),
  };
}

export const demoTickets: Ticket[] = [
  ticket(
    1012,
    "findflow",
    "Erro ao importar planilha de leads",
    'A importação para em 80% e mostra "falha de validação" na coluna telefone.',
    "alta",
    "aberto",
    "Juliana Prado",
    "Inovar Imóveis",
    25,
  ),
  ticket(
    1011,
    "pulse-doacoes",
    "Recibo de doação sem CNPJ",
    "Os recibos emitidos desde ontem saem sem o CNPJ da instituição.",
    "urgente",
    "em_andamento",
    "Pe. Roberto Lima",
    "FAP",
    140,
  ),
  ticket(
    1010,
    "pulse-pep-clinic",
    "Agenda não sincroniza com o celular",
    "Os médicos não veem as consultas novas no aplicativo.",
    "média",
    "aguardando_cliente",
    "Dra. Helena Costa",
    "Clínica Vida",
    420,
  ),
  ticket(
    1009,
    "pulse-eleitoral",
    "Mapa de apoiadores lento",
    "O mapa demora mais de 20 segundos para abrir com o filtro por bairro.",
    "média",
    "em_andamento",
    "Equipe de campanha",
    "Gabinete Tovar Correia Lima",
    900,
  ),
  ticket(
    1008,
    "iax-guardian",
    "Alerta duplicado de câmera offline",
    "Recebemos o mesmo alerta três vezes por minuto.",
    "baixa",
    "resolvido",
    "Carlos Menezes",
    "Paraíba Química",
    2600,
  ),
];

// Exemplos de origem: o 1012 veio do Leo (assistente do FindFlow) e o 1010 foi aberto manualmente pela equipe.
const leo = demoTickets.find((t) => t.number === 1012);
if (leo)
  leo.metadata = {
    origem: "leo",
    resumo_leo:
      "Cliente não consegue importar planilha de leads: a importação para em 80% com erro de validação na coluna telefone. Já tentou salvar em CSV UTF-8 e o erro continua.",
    conversa_leo: [
      { role: "cliente", text: "Oi Leo, a importação da minha planilha de leads trava em 80%." },
      { role: "leo", text: "Entendi! Aparece alguma mensagem de erro na tela?" },
      { role: "cliente", text: 'Sim: "falha de validação" na coluna telefone.' },
      { role: "leo", text: "Tente salvar o arquivo como CSV UTF-8 e importar de novo, por favor." },
      { role: "cliente", text: "Fiz isso e continua igual." },
      { role: "leo", text: "Vou abrir um chamado para a equipe técnica da IAX. Você recebe a resposta por aqui." },
    ],
  };
const manual = demoTickets.find((t) => t.number === 1010);
if (manual) manual.metadata = { origem: "manual", aberto_por: "Camila Andrade" };

export const demoEvents: TicketEvent[] = demoTickets.flatMap((t, i) => {
  const events: TicketEvent[] = [
    {
      id: `demo-ev-${t.number}-1`,
      sequence: i * 10 + 1,
      ticket_id: t.id,
      kind: "criado",
      author_type: "sistema",
      author_id: null,
      author_name: t.requester_name,
      body: t.description,
      is_public: true,
      from_status: null,
      to_status: null,
      created_at: t.created_at,
    },
  ];
  if (t.status !== "aberto")
    events.push({
      id: `demo-ev-${t.number}-2`,
      sequence: i * 10 + 2,
      ticket_id: t.id,
      kind: "mensagem",
      author_type: "equipe",
      author_id: "demo-1",
      author_name: "Camila Andrade",
      body: "Recebemos o chamado e já estamos analisando. Retornamos em breve.",
      is_public: true,
      from_status: null,
      to_status: null,
      created_at: t.first_response_at ?? t.created_at,
    });
  return events;
});
