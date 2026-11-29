import { useState } from 'react';
import { Copy, Check, KeyRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { useSales } from '@/features/sales/data';
import { ApiKeys } from './api-keys';

export function TicketApiDocs() {
  const { admin } = useSales();
  const [copied, setCopied] = useState(false);
  const base = typeof window === 'undefined' ? '/api/public/v1' : `${window.location.origin}/api/public/v1`;
  const example = JSON.stringify({ title: 'Erro ao emitir nota fiscal', description: 'A emissão retorna erro de validação.', priority: 'alta', external_ref: 'ERP-2026-001', requester: { name: 'Equipe de operações', company: 'Empresa cliente' } }, null, 2);
  return <div className="support-api">
    {admin && <ApiKeys />}
    <section className="space-y-5">
      <h2 className="text-lg font-semibold">API de chamados</h2>
      <div className="flex min-w-0 items-center gap-3 rounded-md border border-border bg-card p-3"><code className="min-w-0 flex-1 break-all text-sm">{base}</code><Button size="icon" variant="ghost" aria-label="Copiar endereço da API" title="Copiar endereço da API" onClick={() => { void navigator.clipboard.writeText(base).then(() => { setCopied(true); toast.success('Endereço copiado.'); }).catch(() => toast.error('Não foi possível copiar.')); }}>{copied ? <Check /> : <Copy />}</Button></div>
      <div className="flex items-start gap-3 text-sm text-muted-foreground"><KeyRound className="h-5 w-5 shrink-0 text-primary" /><p>Envie <code>Authorization: Bearer SUA_CHAVE</code> e <code>Content-Type: application/json</code>. Guarde a chave no servidor do sistema de origem, nunca no navegador.</p></div>
      <div className="overflow-x-auto"><table className="support-endpoints"><thead><tr><th>Método</th><th>Endereço</th><th>Resultado</th></tr></thead><tbody>
        <tr><td>POST</td><td><code>/chamados</code></td><td>Abre um chamado. Mesma external_ref retorna o existente.</td></tr>
        <tr><td>GET</td><td><code>/chamados</code></td><td>Lista por status, external_ref, limit (1–100) e before (data ISO).</td></tr>
        <tr><td>GET</td><td><code>/chamados/&#123;id ou número&#125;</code></td><td>Consulta o chamado e seu histórico público.</td></tr>
        <tr><td>POST</td><td><code>/chamados/&#123;id ou número&#125;/mensagens</code></td><td>Envia uma resposta: &#123;"body": "Mensagem"&#125;.</td></tr>
        <tr><td>GET</td><td><code>/notificacoes?after=0&amp;limit=50</code></td><td>Recebe respostas e mudanças de status da equipe.</td></tr>
      </tbody></table></div>
      <div className="grid gap-6 lg:grid-cols-2"><div><h3 className="mb-2 font-semibold">Abrir chamado · corpo JSON</h3><pre className="support-code">{example}</pre></div><div className="space-y-4 text-sm text-muted-foreground"><h3 className="font-semibold text-foreground">Notificações entre sistemas</h3><p>Consulte /notificacoes periodicamente. Salve next_cursor após processar os eventos e envie esse valor no próximo after. Se has_more for true, continue até consumir todas as páginas. Reprocesse com segurança pelo id do evento.</p><p>A API retorna apenas chamados do sistema autenticado. Contatos pessoais, metadados privados e notas internas não são exportados.</p><p>201: criado · 200: consultado ou referência já existente · 401: chave inválida · 404: não encontrado · 409: fechado · 413: corpo acima de 64 KB · 422: dados inválidos.</p><p>Prioridades: baixa, média, alta, urgente. Mensagens públicas reabrem chamados resolvidos ou aguardando cliente. Chamados fechados não recebem mensagens.</p><p>Os sistemas devem usar chamadas de servidor para servidor. Não há envio automático por e-mail ou webhook nesta versão.</p></div></div>
    </section>
  </div>;
}
