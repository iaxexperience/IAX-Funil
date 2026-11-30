import { useState, Suspense } from 'react';
import { useSuspenseQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, Copy, RefreshCw, Ban, MessagesSquare } from 'lucide-react';
import { WebhookBadge, WebhookDialog } from './webhook-settings';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { useSales } from '@/features/sales/data';
import { generateApiKey, sha256Hex, keyPrefix, type ApiClient } from './model';
import { ClientInput } from './validation';

export function ApiKeys() { return <Suspense fallback={<p>Carregando sistemas…</p>}><Keys /></Suspense>; }
function Keys() {
  const { user } = useSales();
  const queryClient = useQueryClient();
  const { data: clients } = useSuspenseQuery({ queryKey: ['support-clients', user?.id], queryFn: async () => {
    const result = await supabase.from('api_clients').select('id,system,name,key_prefix,active,created_at,last_used_at').order('name');
    if (result.error) throw result.error; return result.data;
  } });
  const [open, setOpen] = useState(false);
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<ApiClient | null>(null);
  const [chat, setChat] = useState<{ system: string; name: string } | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['support-clients'] });
  async function create(form: HTMLFormElement) {
    if (!user) return;
    const fd = new FormData(form);
    const parsed = ClientInput.safeParse({ system: fd.get('system'), name: fd.get('name') });
    if (!parsed.success) { toast.error('Use nome e identificador válidos: letras minúsculas, números e hífens.'); return; }
    setBusy(true);
    try {
      const key = generateApiKey();
      const result = await supabase.from('api_clients').insert({ ...parsed.data, key_hash: await sha256Hex(key), key_prefix: keyPrefix(key), created_by: user.id });
      if (result.error) throw result.error;
      setSecret(key); await refresh();
    } catch { toast.error('Não foi possível criar. Verifique se o identificador já existe.'); }
    finally { setBusy(false); }
  }
  async function rotate(c: ApiClient) {
    setBusy(true);
    try {
      const key = generateApiKey();
      const result = await supabase.from('api_clients').update({ key_hash: await sha256Hex(key), key_prefix: keyPrefix(key), active: true }).eq('id', c.id);
      if (result.error) throw result.error;
      setTarget(null); setOpen(true); setSecret(key); await refresh();
    } catch { toast.error('Não foi possível renovar a chave.'); }
    finally { setBusy(false); }
  }
  async function revoke(c: ApiClient) {
    setBusy(true);
    const result = await supabase.from('api_clients').update({ active: false }).eq('id', c.id);
    setBusy(false);
    if (result.error) { toast.error('Não foi possível revogar.'); return; }
    setTarget(null); await refresh(); toast.success('Chave revogada.');
  }
  return <section className="mb-8 border-b border-border pb-7">
    <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3"><h2 className="min-w-0 text-lg font-semibold">Sistemas autorizados</h2><Button size="sm" onClick={() => { setSecret(''); setOpen(true); }}><Plus />Novo sistema</Button></header>
    {!clients.length ? <p className="py-6 text-sm text-muted-foreground">Nenhum sistema autorizado.</p> : <div className="mt-4 overflow-x-auto"><table className="support-endpoints"><thead><tr><th>Sistema</th><th>Chave</th><th>Status</th><th>Último acesso</th><th>Chat</th><th /></tr></thead><tbody>{clients.map(c => <tr key={c.id}><td><b>{c.name}</b><small className="block text-muted-foreground">{c.system}</small></td><td><code>{c.key_prefix}…</code></td><td>{c.active ? 'Ativa' : 'Revogada'}</td><td>{c.last_used_at ? new Date(c.last_used_at).toLocaleString('pt-BR') : 'Nunca'}</td><td><WebhookBadge system={c.system} /></td><td><div className="flex gap-1"><Button size="icon" variant="ghost" aria-label={`Chat interligado ${c.name}`} title="Chat interligado (webhook)" onClick={() => setChat({ system: c.system, name: c.name })}><MessagesSquare /></Button><Button size="icon" variant="ghost" aria-label={`Gerenciar chave ${c.name}`} title="Gerenciar chave" onClick={() => setTarget(c)}><KeyRound /></Button></div></td></tr>)}</tbody></table></div>}
    <Dialog open={open} onOpenChange={value => { setOpen(value); if (!value) setSecret(''); }}><DialogContent><DialogTitle>{secret ? 'Chave criada' : 'Autorizar sistema'}</DialogTitle><DialogDescription>{secret ? 'Copie agora. A chave completa não poderá ser consultada novamente.' : 'Cada sistema terá acesso somente aos próprios chamados.'}</DialogDescription>{secret ? <div className="space-y-4"><textarea aria-label="Chave de API criada" readOnly value={secret} className="w-full resize-none break-all rounded-md border border-border bg-card p-3 font-mono text-sm" /><Button onClick={() => { void navigator.clipboard.writeText(secret).then(() => toast.success('Chave copiada.')).catch(() => toast.error('Não foi possível copiar.')); }}><Copy />Copiar chave</Button></div> : <form className="space-y-4" onSubmit={e => { e.preventDefault(); void create(e.currentTarget); }}><label className="field"><span>Nome do sistema</span><input name="name" required minLength={2} maxLength={120} placeholder="FindFlow" /></label><label className="field"><span>Identificador do sistema</span><input name="system" required pattern="[a-z0-9][a-z0-9-]{1,39}" maxLength={40} placeholder="findflow" /></label><Button type="submit" disabled={busy}><KeyRound />{busy ? 'Criando…' : 'Gerar chave'}</Button></form>}</DialogContent></Dialog>
    <Dialog open={Boolean(target)} onOpenChange={value => { if (!value) setTarget(null); }}><DialogContent><DialogTitle>Chave de {target?.name}</DialogTitle><DialogDescription>Renovar invalida a chave anterior. Revogar interrompe imediatamente o acesso deste sistema.</DialogDescription><div className="flex flex-wrap gap-3"><Button disabled={busy} onClick={() => { if (target) void rotate(target); }}><RefreshCw />Renovar chave</Button><Button variant="destructive" disabled={busy || !target?.active} onClick={() => { if (target) void revoke(target); }}><Ban />Revogar acesso</Button></div></DialogContent></Dialog>
    {chat && <WebhookDialog system={chat.system} name={chat.name} open onOpenChange={(v) => { if (!v) setChat(null); }} />}
  </section>;
}
