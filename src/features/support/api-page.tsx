import { useMemo, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { BookOpen, Check, Copy, KeyRound, ShieldCheck, Ticket, Bell, AlertTriangle, Code2, ListChecks, Send, Search, List, Bot, PenLine, MessagesSquare, Paperclip } from 'lucide-react';
import { toast } from 'sonner';
import { Shell } from '@/features/sales/shared';
import { useSales } from '@/features/sales/data';
import { ApiKeys } from './api-keys';
import kitBanco from './kit/banco.sql.txt?raw';
import kitWebhook from './kit/webhook.ts.txt?raw';
import kitCliente from './kit/cliente.ts.txt?raw';
import kitPrompt from './kit/prompt.txt?raw';
import { knownSystems, priorityLabel, statusLabel, ticketPriorities, ticketStatuses } from './model';

/* Tela de documentação da API de chamados: para os sistemas da IAX (FindFlow, Pulse…) abrirem chamados aqui. */

const sections = [
  { id: 'visao', label: 'Visão geral', icon: BookOpen },
  { id: 'origem', label: 'Leo ou manual', icon: Bot },
  { id: 'chaves', label: 'Sistemas e chaves', icon: KeyRound },
  { id: 'autenticacao', label: 'Autenticação', icon: ShieldCheck },
  { id: 'abrir', label: 'Abrir chamado', icon: Ticket },
  { id: 'listar', label: 'Listar chamados', icon: List },
  { id: 'consultar', label: 'Consultar chamado', icon: Search },
  { id: 'mensagens', label: 'Enviar mensagem', icon: Send },
  { id: 'anexos', label: 'Anexos (imagens e arquivos)', icon: Paperclip },
  { id: 'aprovacao', label: 'Aprovação do cliente', icon: Check },
  { id: 'notificacoes', label: 'Receber respostas', icon: Bell },
  { id: 'chat', label: 'Chats interligados', icon: MessagesSquare },
  { id: 'erros', label: 'Erros', icon: AlertTriangle },
  { id: 'exemplos', label: 'Exemplos de código', icon: Code2 },
  { id: 'checklist', label: 'Checklist', icon: ListChecks },
] as const;

function copy(text: string) {
  void navigator.clipboard
    .writeText(text)
    .then(() => toast.success('Copiado.'))
    .catch(() => toast.error('Não foi possível copiar.'));
}

function Code({ children, label }: { children: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="apd-code">
      <div className="apd-code-bar">
        <span>{label ?? 'JSON'}</span>
        <button
          type="button"
          onClick={() => {
            copy(children);
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          }}
        >
          {done ? <Check size={13} /> : <Copy size={13} />}
          {done ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      <pre>{children}</pre>
    </div>
  );
}

function Endpoint({ method, path, children }: { method: 'GET' | 'POST'; path: string; children?: ReactNode }) {
  return (
    <div className="apd-endpoint">
      <span className={`apd-method ${method.toLowerCase()}`}>{method}</span>
      <code>{path}</code>
      {children}
    </div>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="apd-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Fields({ rows }: { rows: [string, string, string, string?][] }) {
  return (
    <div className="apd-table-wrap">
      <table className="apd-table">
        <thead>
          <tr>
            <th>Campo</th>
            <th>Tipo</th>
            <th>Descrição</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, type, desc, req]) => (
            <tr key={name}>
              <td>
                <code>{name}</code>
                {req && <span className="apd-req">{req}</span>}
              </td>
              <td>{type}</td>
              <td>{desc}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ApiDocsPage() {
  const { role, demo } = useSales();
  const canManageKeys = role === 'admin' || role === 'support';
  const [lang, setLang] = useState<'curl' | 'js' | 'python' | 'php'>('curl');
  const [kit, setKit] = useState<'prompt' | 'banco' | 'webhook' | 'cliente'>('prompt');
  const origin = typeof window === 'undefined' ? 'https://SEU-DOMINIO' : window.location.origin;
  const base = `${origin}/api/public/v1`;

  const createBody = JSON.stringify(
    {
      title: 'Erro ao importar planilha de leads',
      description: 'A importação para em 80% e mostra "falha de validação" na coluna telefone.',
      category: 'Erro',
      priority: 'alta',
      external_ref: 'FF-2026-000123',
      requester: { name: 'Juliana Prado', email: 'juliana@cliente.com.br', phone: '+55 83 99999-0000', company: 'Inovar Imóveis' },
      metadata: { conta_id: 'acc_812', versao_app: '4.12.0', url: '/leads/importar' },
      channel: 'manual',
    },
    null,
    2,
  );

  const leoBody = JSON.stringify(
    {
      title: 'Importação de planilha trava em 80%',
      priority: 'alta',
      external_ref: 'FF-LEO-conv_8812',
      channel: 'leo',
      ai_summary: 'Cliente não consegue importar a planilha de leads: para em 80% com erro de validação na coluna telefone. Já tentou CSV UTF-8.',
      conversation: [
        { role: 'cliente', text: 'Oi Leo, a importação da minha planilha trava em 80%.', at: '2026-11-29T14:00:05Z' },
        { role: 'leo', text: 'Aparece alguma mensagem de erro?', at: '2026-11-29T14:00:07Z' },
        { role: 'cliente', text: 'Sim, falha de validação na coluna telefone.', at: '2026-11-29T14:00:40Z' },
        { role: 'leo', text: 'Vou abrir um chamado para a equipe técnica da IAX.', at: '2026-11-29T14:01:02Z' },
      ],
      requester: { name: 'Juliana Prado', email: 'juliana@cliente.com.br', company: 'Inovar Imóveis' },
      metadata: { conta_id: 'acc_812', conversa_id: 'conv_8812' },
    },
    null,
    2,
  );

  const leoTool = JSON.stringify(
    {
      type: 'function',
      function: {
        name: 'abrir_chamado',
        description: 'Abre um chamado para a equipe de suporte da IAX quando o Leo não consegue resolver ou o cliente pede atendimento humano.',
        parameters: {
          type: 'object',
          required: ['title', 'ai_summary', 'priority'],
          properties: {
            title: { type: 'string', description: 'Resumo curto do problema (3–200 caracteres).' },
            ai_summary: { type: 'string', description: 'O que o cliente relatou e o que já foi tentado.' },
            priority: { type: 'string', enum: [...ticketPriorities] },
            category: { type: 'string', description: 'Erro, Dúvida, Acesso, Financeiro…' },
          },
        },
      },
    },
    null,
    2,
  );

  const ticketResponse = JSON.stringify(
    {
      data: {
        id: '4f0c2b1e-8d7a-4a51-9b1c-2f6e9f7d1a20',
        number: 1012,
        system: 'findflow',
        external_ref: 'FF-2026-000123',
        title: 'Erro ao importar planilha de leads',
        description: 'A importação para em 80%…',
        category: 'Erro',
        priority: 'alta',
        status: 'aberto',
        first_response_at: null,
        resolved_at: null,
        created_at: '2026-11-29T14:02:11.512Z',
        updated_at: '2026-11-29T14:02:11.512Z',
      },
    },
    null,
    2,
  );

  const getResponse = JSON.stringify(
    {
      data: {
        id: '4f0c2b1e-…',
        number: 1012,
        status: 'em_andamento',
        '…': '…',
        events: [
          { id: 'e1…', sequence: 41, kind: 'criado', author_type: 'sistema', body: 'A importação para em 80%…', from_status: null, to_status: null, created_at: '2026-11-29T14:02:11Z' },
          { id: 'e2…', sequence: 44, kind: 'mensagem', author_type: 'equipe', body: 'Olá, Juliana! Já estamos analisando…', from_status: null, to_status: null, created_at: '2026-11-29T14:10:03Z' },
          { id: 'e3…', sequence: 45, kind: 'status', author_type: 'equipe', body: '', from_status: 'aberto', to_status: 'em_andamento', created_at: '2026-11-29T14:10:04Z' },
        ],
      },
    },
    null,
    2,
  );

  const notifResponse = JSON.stringify(
    {
      data: [
        { id: 'e2…', sequence: 44, ticket_id: '4f0c2b1e-…', number: 1012, external_ref: 'FF-2026-000123', status: 'em_andamento', kind: 'mensagem', author_type: 'equipe', body: 'Olá, Juliana! Já estamos analisando…', from_status: null, to_status: null, created_at: '2026-11-29T14:10:03Z' },
      ],
      next_cursor: 44,
      has_more: false,
    },
    null,
    2,
  );

  const errorResponse = JSON.stringify(
    { error: { code: 'invalid_body', message: 'Dados do chamado inválidos.', details: [{ field: 'title', message: 'Too small: expected string to have >=3 characters' }] } },
    null,
    2,
  );

  const examples = useMemo(
    () => ({
      curl: `# Abrir chamado
curl -X POST "${base}/chamados" \\
  -H "Authorization: Bearer $IAX_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"title":"Erro ao importar planilha","description":"Falha na coluna telefone","priority":"alta","external_ref":"FF-2026-000123","requester":{"name":"Juliana Prado","company":"Inovar Imóveis"}}'

# Consultar pelo número
curl "${base}/chamados/1012" -H "Authorization: Bearer $IAX_API_KEY"

# Responder no chamado
curl -X POST "${base}/chamados/1012/mensagens" \\
  -H "Authorization: Bearer $IAX_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"body":"Segue o arquivo que falhou em anexo no sistema.","author_name":"Juliana Prado"}'

# Buscar respostas da equipe IAX desde o último cursor
curl "${base}/notificacoes?after=0&limit=50" -H "Authorization: Bearer $IAX_API_KEY"`,
      js: `// Node 18+ / Deno / Workers — rode no SERVIDOR do seu sistema, nunca no navegador.
const IAX_API = "${base}";
const headers = { Authorization: \`Bearer \${process.env.IAX_API_KEY}\`, "Content-Type": "application/json" };

export async function abrirChamado(input) {
  const res = await fetch(\`\${IAX_API}/chamados\`, { method: "POST", headers, body: JSON.stringify(input) });
  const json = await res.json();
  if (!res.ok) throw new Error(\`\${json.error.code}: \${json.error.message}\`);
  return json.data; // 201 = criado, 200 = external_ref já existia
}

// Polling de respostas (ex.: a cada 1 minuto). Salve o cursor no seu banco.
export async function sincronizarRespostas(cursor) {
  let after = cursor;
  for (;;) {
    const res = await fetch(\`\${IAX_API}/notificacoes?after=\${after}&limit=100\`, { headers });
    const { data, next_cursor, has_more } = await res.json();
    for (const ev of data) await salvarEventoNoSeuSistema(ev); // idempotente pelo ev.id
    after = next_cursor;
    if (!has_more) return after;
  }
}`,
      python: `# pip install requests
import os, requests

IAX_API = "${base}"
HEADERS = {"Authorization": f"Bearer {os.environ['IAX_API_KEY']}"}

def abrir_chamado(payload: dict) -> dict:
    r = requests.post(f"{IAX_API}/chamados", json=payload, headers=HEADERS, timeout=15)
    body = r.json()
    if not r.ok:
        raise RuntimeError(f"{body['error']['code']}: {body['error']['message']}")
    return body["data"]

def responder(numero: int, texto: str, autor: str = "") -> dict:
    r = requests.post(f"{IAX_API}/chamados/{numero}/mensagens",
                      json={"body": texto, "author_name": autor}, headers=HEADERS, timeout=15)
    r.raise_for_status()
    return r.json()["data"]

def notificacoes(after: int = 0):
    r = requests.get(f"{IAX_API}/notificacoes", params={"after": after, "limit": 100}, headers=HEADERS, timeout=15)
    r.raise_for_status()
    return r.json()  # {"data": [...], "next_cursor": 44, "has_more": False}`,
      php: `<?php
// Laravel: use Http facade. Guarde IAX_API_KEY no .env do servidor.
use Illuminate\\Support\\Facades\\Http;

$api = "${base}";
$res = Http::withToken(env('IAX_API_KEY'))
    ->acceptJson()
    ->post("$api/chamados", [
        'title' => 'Erro ao importar planilha de leads',
        'description' => 'Falha na coluna telefone',
        'priority' => 'alta',
        'external_ref' => 'FF-2026-000123',
        'requester' => ['name' => 'Juliana Prado', 'company' => 'Inovar Imóveis'],
    ]);

if ($res->failed()) {
    throw new Exception($res->json('error.code') . ': ' . $res->json('error.message'));
}
$chamado = $res->json('data'); // ['number' => 1012, 'status' => 'aberto', ...]`,
    }),
    [base],
  );

  const langLabel = { curl: 'cURL', js: 'JavaScript', python: 'Python', php: 'PHP' } as const;
  const kitLabel = { prompt: 'Pedido para o Lovable', banco: 'Banco do seu sistema (SQL)', webhook: 'Webhook (Edge Function)', cliente: 'Código de envio (TypeScript)' } as const;
  const kitText = { prompt: kitPrompt, banco: kitBanco, webhook: kitWebhook, cliente: kitCliente }[kit].replaceAll('__BASE__', base);
  const webhookPayload = JSON.stringify(
    {
      type: 'chamado.atualizado',
      system: 'findflow',
      sent_at: '2026-11-29T21:30:05.120Z',
      ticket: { id: '6f1c…', number: 1013, external_ref: 'FF-2026-000123', title: 'Notas fiscais não aparecem', status: 'em_andamento', priority: 'alta' },
      events: [
        { id: '9a2b…', sequence: 57, kind: 'status', body: '', author_name: 'Equipe IAX', from_status: 'aberto', to_status: 'em_andamento', created_at: '2026-11-29T21:30:01Z' },
        {
          id: 'c41d…', sequence: 58, kind: 'mensagem', body: 'Olá! Segue o passo a passo no print.', author_name: 'Camila Andrade', from_status: null, to_status: null, created_at: '2026-11-29T21:30:04Z',
          attachments: [{ id: 'f9e1…', event_id: 'c41d…', name: 'passo-a-passo.png', content_type: 'image/png', size_bytes: 184320, url: 'https://…/storage/v1/object/sign/chamados-anexos/…?token=…', created_at: '2026-11-29T21:30:04Z' }],
        },
      ],
    },
    null,
    2,
  );

  return (
    <Shell area="API de chamados" onNew={() => document.getElementById('chaves')?.scrollIntoView({ behavior: 'smooth' })} newLabel="Gerar chave">
      <div className="apd-page">
        <nav className="apd-toc" aria-label="Seções da documentação">
          {sections.map((s) => (
            <a key={s.id} href={`#${s.id}`}>
              <s.icon size={15} />
              {s.label}
            </a>
          ))}
        </nav>

        <article className="apd-content">
          <Section id="visao" title="Visão geral">
            <p>
              Com esta API, os sistemas da IAX — FindFlow, Pulse Doações, Pulse PEP Clinic, Pulse Eleitoral, IAX Guardian e os próximos — abrem chamados
              direto na central de suporte. A equipe atende na tela <Link to="/chamados" search={{}}>Chamados</Link> e as respostas voltam para o sistema de
              origem.
            </p>
            <div className="apd-flow">
              <div><b>1</b>Seu sistema envia o chamado</div>
              <div><b>2</b>A equipe IAX recebe e é notificada</div>
              <div><b>3</b>A equipe responde e muda o status</div>
              <div><b>4</b>Seu sistema busca as respostas</div>
            </div>
            <div className="apd-base">
              <span>URL base</span>
              <code>{base}</code>
              <button type="button" onClick={() => copy(base)} aria-label="Copiar URL base">
                <Copy size={14} />
              </button>
            </div>
            <ul className="apd-notes">
              <li>Formato JSON em UTF-8, datas em ISO 8601 (UTC).</li>
              <li>Cada sistema enxerga somente os próprios chamados.</li>
              <li>Contatos do solicitante, metadados e notas internas da equipe nunca são devolvidos pela API.</li>
            </ul>
          </Section>

          <Section id="origem" title="Abrir pelo Leo ou de forma manual">
            <p>
              A mesma API atende os dois jeitos de abrir chamado no seu sistema. O que muda é o campo <code>channel</code> e o que você manda junto. Nos dois casos a
              chamada sai do <b>servidor</b> do seu sistema, nunca do navegador ou do app.
            </p>
            <div className="apd-two">
              <div className="apd-card">
                <h3><Bot size={17} />Pelo Leo (assistente de IA)</h3>
                <ol className="apd-steps">
                  <li>O Leo tenta resolver no chat. Se não conseguir (ou o cliente pedir um humano), ele chama a função <code>abrir_chamado</code> do seu backend.</li>
                  <li>Seu backend envia <code>POST /chamados</code> com <code>channel: "leo"</code>, o <code>ai_summary</code> e a <code>conversation</code>.</li>
                  <li>Use <code>external_ref</code> = id da conversa: se o Leo repetir a chamada, não duplica.</li>
                  <li>O Leo responde ao cliente: <i>“Abri o chamado #1012 para a equipe IAX.”</i></li>
                  <li>Seu backend lê <code>/notificacoes</code> e o Leo repassa no chat as respostas da equipe; o que o cliente escrever depois vai em <code>/mensagens</code>.</li>
                </ol>
              </div>
              <div className="apd-card">
                <h3><PenLine size={17} />Manual (formulário)</h3>
                <ol className="apd-steps">
                  <li>O usuário preenche “Abrir chamado” no seu sistema: título, descrição, prioridade.</li>
                  <li>Seu backend completa <code>requester</code> com os dados do usuário logado e <code>metadata</code> com conta, versão e página.</li>
                  <li>Envia <code>POST /chamados</code> com <code>channel: "manual"</code> e <code>external_ref</code> = id do chamado no seu banco.</li>
                  <li>Mostre o número devolvido (<code>number</code>) e uma tela “Meus chamados” com <code>GET /chamados</code>.</li>
                </ol>
                <p className="apd-muted">A equipe IAX também abre chamados manuais direto na tela <Link to="/chamados" search={{}}>Chamados</Link> (botão “Novo chamado manual”), quando o cliente liga ou manda e-mail.</p>
              </div>
            </div>
            <Code label="Chamado aberto pelo Leo · corpo">{leoBody}</Code>
            <Code label="Ferramenta para o Leo chamar (function calling)">{leoTool}</Code>
            <ul className="apd-notes">
              <li>Na fila da equipe aparece o selo <b>Leo · IA</b>, <b>Manual</b> ou <b>Integração</b>, e o chamado mostra o resumo e a conversa do Leo.</li>
              <li>A triagem com IA da equipe também lê a conversa do Leo para classificar a urgência.</li>
              <li>Peça ao Leo para confirmar com o cliente antes de abrir, e nunca mande senhas ou dados de cartão na conversa.</li>
            </ul>
          </Section>

          <Section id="chaves" title="Sistemas e chaves">
            <p>Cada sistema recebe uma chave própria. A chave completa aparece uma única vez, na criação ou renovação — guarde-a no cofre de segredos do servidor do sistema.</p>
            <p className="apd-muted">Identificadores sugeridos: {knownSystems.map((k) => <code key={k.system}>{k.system}</code>)}</p>
            {demo ? (
              <p className="apd-callout">Entre com uma conta de Proprietário ou de Chamados e API para criar e revogar chaves.</p>
            ) : canManageKeys ? (
              <ApiKeys />
            ) : (
              <p className="apd-callout">Somente o Proprietário e o nível Chamados e API criam, renovam e revogam chaves.</p>
            )}
          </Section>

          <Section id="autenticacao" title="Autenticação">
            <p>Envie a chave em todas as requisições no cabeçalho <code>Authorization</code>:</p>
            <Code label="Cabeçalhos">{`Authorization: Bearer iax_live_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
Content-Type: application/json`}</Code>
            <ul className="apd-notes">
              <li>As chaves começam com <code>iax_live_</code> e têm 49 caracteres.</li>
              <li>Faça as chamadas de servidor para servidor. Nunca coloque a chave em aplicativo, site ou JavaScript do navegador.</li>
              <li>Renovar a chave invalida a anterior na hora; revogar bloqueia o sistema até gerar uma nova.</li>
            </ul>
          </Section>

          <Section id="abrir" title="Abrir chamado">
            <Endpoint method="POST" path="/chamados" />
            <p>
              Cria um chamado. Se enviar <code>external_ref</code> (o id do chamado no seu sistema), a chamada é <b>idempotente</b>: repetir com a mesma
              referência devolve o chamado existente com status <code>200</code> em vez de duplicar.
            </p>
            <Fields
              rows={[
                ['title', 'texto (3–200)', 'Resumo do problema.', 'obrigatório'],
                ['description', 'texto (até 10.000)', 'Detalhes, passos para reproduzir, mensagens de erro.'],
                ['category', 'texto (até 60)', 'Ex.: Erro, Dúvida, Acesso, Financeiro. Padrão: Suporte.'],
                ['priority', ticketPriorities.join(' | '), 'Padrão: média. A equipe pode reclassificar (inclusive com a triagem por IA).'],
                ['external_ref', 'texto (até 120)', 'Id do chamado no seu sistema. Único por sistema.'],
                ['requester.name', 'texto', 'Quem abriu o chamado.'],
                ['requester.email', 'e-mail', 'Contato do solicitante (visível só para a equipe).'],
                ['requester.phone', 'texto', 'Telefone/WhatsApp do solicitante.'],
                ['requester.company', 'texto', 'Empresa/cliente do solicitante.'],
                ['metadata', 'objeto', 'Dados livres para a equipe: id da conta, versão, URL, navegador…'],
                ['channel', 'leo | manual | api', 'Como o chamado foi aberto no seu sistema. Padrão: api. Aparece como selo na fila da equipe.'],
                ['ai_summary', 'texto (até 2.000)', 'Resumo do problema escrito pelo Leo. Se a description vier vazia, o resumo vira a descrição.'],
                ['conversation', 'lista (até 100)', 'Conversa do cliente com o Leo: [{ role: "cliente" | "leo", text, at? }]. Só a equipe IAX vê.'],
              ]}
            />
            <Code label="Corpo da requisição">{createBody}</Code>
            <Code label="Resposta 201 Created">{ticketResponse}</Code>
          </Section>

          <Section id="listar" title="Listar chamados">
            <Endpoint method="GET" path="/chamados?status=aberto&limit=50" />
            <Fields
              rows={[
                ['status', ticketStatuses.join(' | '), 'Filtra pelo status.'],
                ['external_ref', 'texto', 'Busca pelo id do seu sistema.'],
                ['limit', 'número (1–100)', 'Padrão: 50. Ordem: mais recentes primeiro.'],
                ['before', 'data ISO', 'Paginação: chamados criados antes desta data (use o created_at do último item).'],
              ]}
            />
            <p className="apd-muted">Resposta: <code>{'{ "data": [ …chamados ] }'}</code></p>
          </Section>

          <Section id="consultar" title="Consultar chamado">
            <Endpoint method="GET" path="/chamados/{id ou número}" />
            <p>Aceita o <code>id</code> (uuid) ou o <code>number</code> (ex.: 1012). Retorna o chamado com o histórico público em <code>events</code>.</p>
            <Code label="Resposta 200">{getResponse}</Code>
            <div className="apd-chips">
              <span>Status:</span>
              {ticketStatuses.map((s) => (
                <span key={s} className={`ch-status ${s}`}>
                  <code>{s}</code> · {statusLabel[s]}
                </span>
              ))}
            </div>
            <div className="apd-chips">
              <span>Eventos:</span>
              <code>criado</code>
              <code>mensagem</code>
              <code>status</code>
              <code>atribuicao</code>
              <span>· autor:</span>
              <code>sistema</code>
              <code>equipe</code>
            </div>
          </Section>

          <Section id="mensagens" title="Enviar mensagem">
            <Endpoint method="POST" path="/chamados/{id ou número}/mensagens" />
            <p className="apd-muted">
              Em <code>{'{id ou número}'}</code> você também pode usar o <b>id do seu próprio sistema</b> com o prefixo <code>ref:</code>, por exemplo{' '}
              <code>/chamados/ref:FF-2026-000123/mensagens</code>. Assim não precisa guardar o número do IAX Funil.
            </p>
            <p>
              Adiciona uma resposta do solicitante. Se o chamado estiver <code>aguardando_cliente</code> ou <code>resolvido</code>, ele volta para{' '}
              <code>em_andamento</code>. Chamados <code>fechado</code> retornam <code>409</code>: abra um novo.
            </p>
            <Fields
              rows={[
                ['body', 'texto (1–10.000)', 'Mensagem.', 'obrigatório'],
                ['author_name', 'texto (até 120)', 'Nome de quem respondeu. Padrão: nome do sistema.'],
              ]}
            />
            <Code label="Corpo">{`{ "body": "Testei de novo e o erro continua na linha 57.", "author_name": "Juliana Prado" }`}</Code>
          </Section>

          <Section id="anexos" title="Anexos (imagens e arquivos)">
            <p>
              Prints, fotos, PDFs, planilhas e outros arquivos podem vir junto com o chamado ou com qualquer mensagem. A equipe vê as imagens em
              miniatura e baixa os arquivos direto do chamado. Limite: <b>10 arquivos de até 10 MB</b> por envio.
            </p>
            <h3 className="apd-h3">1. Junto do chamado ou da mensagem (JSON)</h3>
            <p>
              Adicione <code>attachments</code> no corpo de <code>POST /chamados</code> ou de <code>POST /chamados/{'{id}'}/mensagens</code>. Cada anexo vai
              em <b>base64</b> ou como <b>link https</b> (o IAX Funil baixa e guarda uma cópia). Na mensagem, o <code>body</code> pode ficar vazio quando houver anexo.
            </p>
            <Fields
              rows={[
                ['attachments[].name', 'texto (até 200)', 'Nome do arquivo com extensão, ex.: erro-tela.png.', 'obrigatório'],
                ['attachments[].data_base64', 'texto', 'Conteúdo em base64 (aceita o prefixo data:image/png;base64,).'],
                ['attachments[].url', 'https://…', 'Ou um link para baixar (ex.: link assinado do Storage). Válido por pelo menos 1 minuto.'],
                ['attachments[].content_type', 'texto', 'Opcional. Ex.: image/png, application/pdf. Se faltar, é deduzido pela extensão.'],
              ]}
            />
            <Code label="POST /chamados com anexos">{`{
  "title": "Erro ao emitir nota",
  "description": "Aparece a mensagem da imagem ao salvar.",
  "external_ref": "FF-2026-000123",
  "attachments": [
    { "name": "erro.png", "data_base64": "iVBORw0KGgoAAAANSUhEUgAA..." },
    { "name": "nota-123.pdf", "url": "https://seu-projeto.supabase.co/storage/v1/object/sign/anexos/nota-123.pdf?token=..." }
  ]
}`}</Code>
            <h3 className="apd-h3">2. Upload direto (multipart), para arquivos grandes</h3>
            <Endpoint method="POST" path="/chamados/{id, número ou ref:id-local}/anexos" />
            <p>
              Envie <code>multipart/form-data</code> com um ou mais arquivos no campo <code>file</code>, mais <code>body</code> (texto opcional) e{' '}
              <code>author_name</code>. Cria uma mensagem com os arquivos.
            </p>
            <Code label="cURL">{`curl -X POST "${base}/chamados/ref:FF-2026-000123/anexos" \\
  -H "Authorization: Bearer $IAX_API_KEY" \\
  -F "file=@erro.png" -F "file=@nota-123.pdf" \\
  -F "body=Seguem o print e a nota" -F "author_name=Juliana Prado"`}</Code>
            <h3 className="apd-h3">Consultar anexos</h3>
            <p>
              <code>GET /chamados/{'{id}'}</code> e <code>GET /chamados/{'{id}'}/anexos</code> devolvem <code>attachments</code> com <code>url</code> assinada
              (válida por 1 hora) e <code>event_id</code> (a mensagem a que o arquivo pertence).
            </p>
            <ul className="apd-check">
              <li>Bloqueados por segurança: executáveis e scripts (.exe, .bat, .js, .sh, .html, .php…).</li>
              <li>
                Sentido de volta: quando a equipe anexa arquivos na resposta, eles chegam em <code>events[].attachments</code> no webhook e no{' '}
                <code>/notificacoes</code> (veja <a href="#chat">Chats interligados</a>).
              </li>
              <li>Erros: <code>413 attachment_too_large</code> (mais de 10 MB) · <code>422 attachment_type_blocked</code> · <code>422 attachment_download_failed</code> (link não abriu) · <code>422 too_many_attachments</code>.</li>
              <li>Se um anexo falhar, o chamado <b>não</b> é criado: corrija e reenvie (o <code>external_ref</code> evita duplicar).</li>
            </ul>
          </Section>

          <Section id="aprovacao" title="Aprovação do cliente">
            <Endpoint method="POST" path="/chamados/{id, número ou ref:id-local}/avaliacao" />
            <p>
              Quando a equipe marca o chamado como <code>resolvido</code>, o seu sistema recebe o status pelo webhook e deve mostrar ao cliente um
              alerta no chat: <b>&quot;Houve movimentação no seu chamado. O problema foi resolvido?&quot;</b> com três botões:{' '}
              <b>Aprovado</b>, <b>Aprovado em partes</b> e <b>Rejeitado</b>.
            </p>
            <div className="apd-table-wrap">
              <table className="apd-table">
                <thead>
                  <tr>
                    <th>Resposta do cliente</th>
                    <th>Chame</th>
                    <th>Resultado</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><td>Aprovado</td><td><code>{'{ "resultado": "aprovado" }'}</code></td><td>Chamado <b>fechado</b>: o chat fica <b>trancado</b> dos dois lados.</td></tr>
                  <tr><td>Aprovado em partes</td><td><code>{'{ "resultado": "parcial", "comentario": "Falta a nota 123" }'}</code></td><td><b>Reabre sozinho</b> (em_andamento), prioridade sobe para alta e o <b>suporte recebe um alerta</b>. Chat continua aberto.</td></tr>
                  <tr><td>Rejeitado</td><td><code>{'{ "resultado": "rejeitado", "comentario": "Continua sem aparecer" }'}</code></td><td><b>Reabre sozinho</b> (em_andamento), prioridade sobe para alta e o <b>suporte recebe um alerta</b>. Chat continua aberto.</td></tr>
                  <tr><td>Não respondeu em 24 h</td><td>(nada)</td><td>O IAX Funil <b>encerra sozinho</b> e envia o status <code>fechado</code> pelo webhook: tranque o chat.</td></tr>
                </tbody>
              </table>
            </div>
            <Fields
              rows={[
                ['resultado', 'aprovado | parcial | rejeitado', 'O botão que o cliente clicou.', 'obrigatório'],
                ['comentario', 'texto (até 2.000)', 'O que faltou (peça ao cliente em "em partes" e "rejeitado").'],
                ['author_name', 'texto (até 120)', 'Nome do cliente.'],
              ]}
            />
            <p className="apd-muted">
              Respostas: <code>200</code> com o chamado atualizado · <code>409 ticket_closed</code> se já foi encerrado. O cliente (ou o Leo, a pedido dele) também pode
              encerrar a qualquer momento com <code>{'{ "resultado": "aprovado" }'}</code>, mesmo antes de a equipe marcar Resolvido. Repetir a aprovação é seguro. Se o cliente escrever no chat de um chamado Resolvido, ele também volta para Em andamento.
            </p>
          </Section>

          <Section id="notificacoes" title="Receber respostas da equipe">
            <Endpoint method="GET" path="/notificacoes?after=0&limit=50" />
            <p>
              Devolve, em ordem, as mensagens públicas e mudanças de status feitas pela equipe IAX nos chamados do seu sistema. Use como um <b>feed com
              cursor</b>:
            </p>
            <ol className="apd-steps">
              <li>Na primeira vez, chame com <code>after=0</code>.</li>
              <li>Processe os eventos de <code>data</code> (use o <code>id</code> para não duplicar).</li>
              <li>Salve <code>next_cursor</code> no seu banco e use como <code>after</code> na próxima chamada.</li>
              <li>Se <code>has_more</code> for <code>true</code>, chame de novo imediatamente.</li>
              <li>Repita a cada 30–60 segundos (ou no intervalo que fizer sentido).</li>
            </ol>
            <Code label="Resposta 200">{notifResponse}</Code>
          </Section>

          <Section id="chat" title="Chats interligados (as duas direções)">
            <p>
              O chat do chamado no seu sistema e o chat aqui no IAX Funil ficam <b>ligados</b>: o que o cliente escreve lá aparece aqui, e o que a equipe
              responde aqui aparece lá <b>na hora</b>, sem o seu sistema precisar ficar consultando.
            </p>
            <div className="apd-table-wrap">
              <table className="apd-table">
                <thead>
                  <tr>
                    <th>Quando</th>
                    <th>Direção</th>
                    <th>Como</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><td>Chamado criado (formulário <b>ou Leo</b>)</td><td>Seu sistema → IAX Funil</td><td><code>POST /chamados</code> com <code>external_ref</code> = id local</td></tr>
                  <tr><td>Cliente escreve no chat</td><td>Seu sistema → IAX Funil</td><td><code>{'POST /chamados/ref:{id local}/mensagens'}</code></td></tr>
                  <tr><td>Equipe responde ou muda o status</td><td>IAX Funil → seu sistema</td><td><b>Webhook</b>: POST assinado na URL que você cadastrar</td></tr>
                  <tr><td>Webhook fora do ar</td><td>Seu sistema → IAX Funil</td><td>Reserva: <code>{'GET /notificacoes?after=…'}</code> a cada 5 min</td></tr>
                </tbody>
              </table>
            </div>

            <h3 className="apd-h3">Como ligar</h3>
            <ol className="apd-steps">
              <li>No seu sistema, rode o <b>Banco</b> e publique o <b>Webhook</b> (abas abaixo), ou cole o <b>Pedido para o Lovable</b> no projeto do seu sistema.</li>
              <li>Aqui em <a href="#chaves">Sistemas e chaves</a>, clique no ícone de <b>Chat</b> do sistema, cole a URL do webhook e clique em <b>Salvar</b>.</li>
              <li>Copie o <b>segredo</b> (<code>whsec_…</code>, aparece uma vez) e guarde no seu sistema como <code>IAX_WEBHOOK_SECRET</code>.</li>
              <li>Clique em <b>Testar</b>: o seu sistema deve responder HTTP 200.</li>
              <li>Abra um chamado novo pelo seu sistema, responda aqui e veja a resposta chegar lá.</li>
            </ol>

            <h3 className="apd-h3">O que o webhook recebe</h3>
            <Fields
              rows={[
                ['X-IAX-Event', 'cabeçalho', 'chamado.atualizado (respostas/status) ou ping (botão Testar).'],
                ['X-IAX-Timestamp', 'cabeçalho', 'Segundos Unix. Recuse se tiver mais de 5 minutos.'],
                ['X-IAX-Signature', 'cabeçalho', 'sha256=HEX de HMAC-SHA256(segredo, "timestamp.corpo"). Recuse (401) se não bater.'],
                ['ticket.external_ref', 'texto', 'O id do chamado no seu sistema: use para achar o chamado local.'],
                ['events[]', 'lista', 'Em ordem. kind = mensagem (body, author_name) ou status (from_status → to_status). Use events[].id para não duplicar.'],
                ['events[].attachments[]', 'lista', 'Imagens e arquivos que a equipe anexou na resposta: name, content_type, size_bytes e url assinada (válida por 7 dias). Copie para o seu armazenamento.'],
              ]}
            />
            <Code label="Corpo do webhook (POST)">{webhookPayload}</Code>
            <ul className="apd-check">
              <li>Responda <b>2xx</b> quando gravar. Qualquer outra resposta (ou mais de 15 s) conta como falha: o IAX Funil guarda e reenvia na próxima atualização ou pelo botão <b>Reenviar pendentes</b>, sempre em ordem.</li>
              <li>Mensagens que o seu sistema mandou para cá <b>não</b> voltam pelo webhook (sem eco). Notas internas da equipe também não são enviadas.</li>
            </ul>

            <h3 className="apd-h3">Kit pronto para o seu sistema</h3>
            <div className="apd-tabs" role="tablist">
              {(Object.keys(kitLabel) as (keyof typeof kitLabel)[]).map((k) => (
                <button key={k} type="button" role="tab" aria-selected={kit === k} className={kit === k ? 'on' : ''} onClick={() => setKit(k)}>
                  {kitLabel[k]}
                </button>
              ))}
            </div>
            <Code label={kitLabel[kit]}>{kitText}</Code>
          </Section>

          <Section id="erros" title="Erros">
            <p>Todos os erros seguem o mesmo formato:</p>
            <Code label="Corpo do erro">{errorResponse}</Code>
            <div className="apd-table-wrap">
              <table className="apd-table">
                <thead>
                  <tr>
                    <th>HTTP</th>
                    <th>code</th>
                    <th>Quando acontece</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['200', '—', 'Consulta ok, ou external_ref já existia (chamado não duplicado).'],
                    ['201', '—', 'Chamado ou mensagem criado.'],
                    ['400', 'invalid_json', 'O corpo não é um JSON válido.'],
                    ['401', 'unauthorized', 'Chave ausente, inválida ou revogada.'],
                    ['404', 'not_found', 'Chamado não existe ou é de outro sistema.'],
                    ['409', 'ticket_closed', 'Mensagem em chamado fechado.'],
                    ['413', 'payload_too_large', 'Corpo acima de 500 KB.'],
                    
                    ['422', 'invalid_body / invalid_query', 'Campos inválidos — veja details.'],
                    ['500 / 503', 'internal_error / unavailable', 'Falha temporária. Tente de novo com espera crescente (1s, 2s, 4s…).'],
                  ].map(([http, code, when]) => (
                    <tr key={`${http}-${code}`}>
                      <td><b>{http}</b></td>
                      <td><code>{code}</code></td>
                      <td>{when}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section id="exemplos" title="Exemplos de código">
            <div className="apd-tabs" role="tablist">
              {(Object.keys(langLabel) as (keyof typeof langLabel)[]).map((k) => (
                <button key={k} type="button" role="tab" aria-selected={lang === k} className={lang === k ? 'on' : ''} onClick={() => setLang(k)}>
                  {langLabel[k]}
                </button>
              ))}
            </div>
            <Code label={langLabel[lang]}>{examples[lang]}</Code>
          </Section>

          <Section id="checklist" title="Checklist de integração">
            <ul className="apd-check">
              <li>Gerar a chave do sistema nesta tela e guardar como segredo <code>IAX_API_KEY</code> no servidor.</li>
              <li>Enviar <code>external_ref</code> com o id do chamado no seu sistema (evita duplicados em reenvios).</li>
              <li>Mapear a prioridade: {ticketPriorities.map((p) => priorityLabel[p]).join(', ')}.</li>
              <li>Tratar 401 (chave revogada), 422 (validação) e repetir 5xx com espera.</li>
              <li>Enviar também os chamados abertos pelo <b>Leo</b> (não só os do formulário), com <code>channel: "leo"</code>.</li>
              <li>Enviar as mensagens do cliente para <code>{'/chamados/ref:{id local}/mensagens'}</code>, com os <b>anexos</b> (imagens e arquivos) em <code>attachments</code>.</li>
              <li>Ao receber <code>resolvido</code>, pedir a aprovação do cliente e chamar <code>/avaliacao</code>; ao receber <code>fechado</code>, trancar o chat.</li>
              <li>Publicar o webhook, cadastrar a URL em <b>Sistemas e chaves → Chat</b> e clicar em <b>Testar</b> (veja <a href="#chat">Chats interligados</a>).</li>
              <li>Reserva: agendar a leitura de <code>/notificacoes</code> e salvar o <code>next_cursor</code>.</li>
              <li>Mostrar ao seu usuário as respostas e o status vindos da IAX.</li>
              <li>Abrir um chamado de teste e conferir em <Link to="/chamados" search={{}}>Chamados</Link>.</li>
            </ul>
          </Section>
        </article>
      </div>
    </Shell>
  );
}
