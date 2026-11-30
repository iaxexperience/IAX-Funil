import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, CircleAlert, Copy, Loader2, PlugZap, RefreshCw, Repeat, Save, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { webhookInfo, webhookResync, webhookRetry, webhookSave, webhookTest, type WebhookTestResult } from './webhooks';

const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** Status curto do webhook para a tabela de sistemas. */
export function WebhookBadge({ system }: { system: string }) {
  const info = useQuery({ queryKey: ['support-webhook', system], queryFn: () => webhookInfo({ data: { system } }), retry: false, staleTime: 30_000 });
  const d = info.data;
  if (!d) return <span className="wh-badge">…</span>;
  if (!d.ok || !d.configured) return <span className="wh-badge off">Não ligado</span>;
  if (!d.active) return <span className="wh-badge off">Pausado</span>;
  if (d.lastError) return <span className="wh-badge bad" title={d.lastError}>Com falha</span>;
  return <span className="wh-badge on">Ligado</span>;
}

export function WebhookDialog({ system, name, open, onOpenChange }: { system: string; name: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const queryClient = useQueryClient();
  const info = useQuery({ queryKey: ['support-webhook', system], enabled: open, queryFn: () => webhookInfo({ data: { system } }), retry: false });
  const d = info.data?.ok ? info.data : null;
  const [url, setUrl] = useState('');
  const [active, setActive] = useState(true);
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState<'' | 'save' | 'test' | 'retry' | 'rotate' | 'sync'>('');
  const [test, setTest] = useState<WebhookTestResult | null>(null);

  useEffect(() => {
    if (!open) {
      setSecret('');
      setTest(null);
      return;
    }
    if (d) {
      setUrl(d.url);
      setActive(d.active);
    }
  }, [open, d?.url, d?.active]); // eslint-disable-line react-hooks/exhaustive-deps

  const reload = () => queryClient.invalidateQueries({ queryKey: ['support-webhook', system] });

  async function save(rotateSecret = false) {
    setBusy(rotateSecret ? 'rotate' : 'save');
    try {
      const r = await webhookSave({ data: { system, url, active, rotateSecret } });
      if (!r.ok) return void toast.error(r.error);
      if (r.secret) setSecret(r.secret);
      toast.success(r.secret ? 'Salvo. Copie o segredo abaixo e coloque no outro sistema.' : 'Webhook salvo.');
      await reload();
    } catch (error) {
      toast.error(error instanceof Error && /url|https/i.test(error.message) ? 'Informe a URL completa, começando com https://' : 'Não foi possível salvar.');
    } finally {
      setBusy('');
    }
  }

  async function runTest() {
    setBusy('test');
    setTest(null);
    try {
      setTest(await webhookTest({ data: { system } }));
      await reload();
    } finally {
      setBusy('');
    }
  }

  async function retry() {
    setBusy('retry');
    try {
      const r = await webhookRetry({ data: { system } });
      if (r.error) toast.error(`Falhou: ${r.error}`);
      else toast.success(r.delivered ? `${r.delivered} atualização(ões) entregue(s).` : 'Nada pendente.');
      await reload();
    } finally {
      setBusy('');
    }
  }

  async function resync() {
    setBusy('sync');
    try {
      const r = await webhookResync({ data: { system } });
      if (r.error && !r.sent) toast.error(r.error);
      else if (r.failed) toast.warning(`${r.sent} chamado(s) sincronizado(s), ${r.failed} com falha: ${r.error}`);
      else toast.success(`Status de ${r.sent} chamado(s) enviado(s) para o ${name}.`);
      await reload();
    } finally {
      setBusy('');
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="wh-dialog">
        <DialogTitle>Chat interligado · {name}</DialogTitle>
        <DialogDescription>
          Quando a equipe responder ou mudar o status de um chamado de <b>{system}</b>, o IAX Funil envia na hora para a URL abaixo (POST assinado).
          O outro sistema manda as mensagens do cliente para cá pela API.
        </DialogDescription>

        {info.data && !info.data.ok && <p className="gd-error"><CircleAlert size={15} />{info.data.error}</p>}

        <label className="gd-field">
          <span>URL do webhook no {name}</span>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/functions/v1/iax-funil-webhook" spellCheck={false} autoComplete="off" />
          <small>Endereço do outro sistema que recebe as respostas. Veja o código pronto em “Chats interligados” nesta página.</small>
        </label>

        <label className="gd-toggle">
          <span><b>Envio ativo</b><small>Pausado, nada é enviado; as respostas ficam guardadas e saem ao reativar (ou pelo feed /notificacoes).</small></span>
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        </label>

        {secret ? (
          <div className="wh-secret">
            <b>Segredo de assinatura (aparece só agora)</b>
            <code>{secret}</code>
            <Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(secret).then(() => toast.success('Segredo copiado.'))}><Copy size={14} />Copiar</Button>
            <small>Guarde no outro sistema como <code>IAX_WEBHOOK_SECRET</code>. Ele confere a assinatura <code>X-IAX-Signature</code> com este valor.</small>
          </div>
        ) : d?.secretHint ? (
          <p className="wh-muted">Segredo salvo <code>{d.secretHint}</code>. Se perdeu, gere outro (o anterior deixa de valer).</p>
        ) : null}

        {test && (
          <p className={`gd-result ${test.ok ? 'ok' : 'bad'}`}>
            {test.ok ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
            {test.ok ? `O ${name} respondeu HTTP ${test.status} em ${test.ms} ms.` : test.status === 401 || test.status === 403 ? `HTTP ${test.status}: o ${name} recusou a assinatura. Confira o segredo.` : test.error}
          </p>
        )}

        <div className="gd-actions">
          <Button onClick={() => void save()} disabled={!!busy || !url}>{busy === 'save' ? <Loader2 className="animate-spin" size={15} /> : <Save size={15} />}Salvar</Button>
          <Button variant="outline" onClick={() => void runTest()} disabled={!!busy || !d?.configured}>{busy === 'test' ? <Loader2 className="animate-spin" size={15} /> : <PlugZap size={15} />}Testar</Button>
          <Button variant="outline" onClick={() => void retry()} disabled={!!busy || !d?.configured}>{busy === 'retry' ? <Loader2 className="animate-spin" size={15} /> : <Send size={15} />}Reenviar pendentes</Button>
          <Button variant="outline" onClick={() => void resync()} disabled={!!busy || !d?.configured} title={`Reenvia ao ${name} o status atual de todos os chamados (o IAX Funil é a fonte da verdade)`}>{busy === 'sync' ? <Loader2 className="animate-spin" size={15} /> : <Repeat size={15} />}Sincronizar status</Button>
          <Button variant="ghost" onClick={() => void save(true)} disabled={!!busy || !d?.configured}>{busy === 'rotate' ? <Loader2 className="animate-spin" size={15} /> : <RefreshCw size={15} />}Gerar novo segredo</Button>
        </div>

        {d && (
          <div className="wh-log">
            <div className="wh-log-head">
              <b>Últimas entregas</b>
              {d.lastError && <span className="wh-badge bad">Última falha: {d.lastError}</span>}
            </div>
            {!d.deliveries.length ? (
              <p className="wh-muted">Nenhuma entrega ainda. Use “Testar” ou responda um chamado de {name}.</p>
            ) : (
              <ul>
                {d.deliveries.map((x) => (
                  <li key={x.id} className={x.ok ? 'ok' : 'bad'}>
                    <span>{when(x.created_at)}</span>
                    <span>{x.kind === 'ping' ? 'Teste' : x.kind === 'sincronizar' ? `Sincronização · ${x.events} chamado(s)` : `#${x.ticket_number} · ${x.events} evento(s)`}</span>
                    <span>{x.ok ? `HTTP ${x.status}` : x.error || `HTTP ${x.status}`}</span>
                    <span>{x.ms} ms</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
