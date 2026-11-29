import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, CircleAlert, Eye, EyeOff, Loader2, PlugZap, RefreshCw, Save, ShieldCheck, ShieldAlert, Lock, Activity } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSales } from '@/features/sales/data';
import { Shell } from '@/features/sales/shared';
import { guardianFlags, guardianSave, guardianStatus, guardianTest, guardianVerify, type GuardianTestResult, type GuardianVerifyResult } from './guardian';

const events = [
  { type: 'login_success', when: 'Login aceito' },
  { type: 'login_failed', when: 'Senha errada ou login recusado' },
  { type: 'role_changed', when: 'Novo usuário ou troca de nível' },
  { type: 'member_deactivated', when: 'Usuário desativado' },
  { type: 'report_exported', when: 'Relatório exportado em CSV' },
  { type: 'ai_prompt', when: 'Uso da IA (sem o texto)' },
  { type: 'api_read', when: 'Sistema consulta chamados pela API' },
];

const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

export function GuardianPage() {
  const { demo } = useSales();
  const queryClient = useQueryClient();
  const status = useQuery({ queryKey: ['guardian-status'], enabled: !demo, queryFn: () => guardianStatus(), retry: false });
  const flags = useQuery({ queryKey: ['guardian-flags'], enabled: !demo, queryFn: () => guardianFlags(), retry: false });
  const s = status.data?.ok ? status.data : null;

  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [companyId, setCompanyId] = useState('iax-funil');
  const [eventsEnabled, setEventsEnabled] = useState(true);
  const [enforce, setEnforce] = useState(false);
  const [busy, setBusy] = useState<'' | 'save' | 'test' | 'verify'>('');
  const [test, setTest] = useState<GuardianTestResult | null>(null);
  const [verify, setVerify] = useState<GuardianVerifyResult | null>(null);

  useEffect(() => {
    if (!s) return;
    setBaseUrl(s.baseUrl);
    setCompanyId(s.companyId);
    setEventsEnabled(s.eventsEnabled);
    setEnforce(s.enforce);
  }, [s?.baseUrl, s?.companyId, s?.eventsEnabled, s?.enforce]); // eslint-disable-line react-hooks/exhaustive-deps

  const configured = Boolean(s?.configured);

  async function save() {
    setBusy('save');
    try {
      const res = await guardianSave({ data: { baseUrl, apiKey: apiKey || undefined, companyId, eventsEnabled, enforce } });
      if (!res.ok) return void toast.error(res.error);
      toast.success('Configuração do Guardian salva.');
      setApiKey('');
      await queryClient.invalidateQueries({ queryKey: ['guardian-status'] });
    } catch {
      toast.error('Confira a URL (ex.: https://iaxguardian.com.br) e tente de novo.');
    } finally {
      setBusy('');
    }
  }

  async function runTest() {
    setBusy('test');
    setTest(null);
    try {
      setTest(await guardianTest({ data: { baseUrl: baseUrl || undefined, apiKey: apiKey || undefined, companyId: companyId || undefined } }));
    } catch {
      setTest({ ok: false, error: 'Confira a URL e tente de novo.' });
    } finally {
      setBusy('');
    }
  }

  async function runVerify() {
    setBusy('verify');
    setVerify(null);
    try {
      setVerify(await guardianVerify());
    } catch {
      setVerify({ ok: false, error: 'Não foi possível verificar.' });
    } finally {
      setBusy('');
    }
  }

  const testText = (t: GuardianTestResult) =>
    !t.ok ? t.error
      : t.reason === 'ok' ? `Conectado: evento de teste aceito (HTTP ${t.status}) em ${t.ms} ms.`
      : t.status === 401 ? 'Chave recusada (HTTP 401). Confira a chave de API.'
      : t.status === 400 ? 'O Guardian recusou o evento (HTTP 400: campo obrigatório).'
      : t.status === 404 ? 'Endereço não encontrado (HTTP 404). Confira a URL de ingestão.'
      : t.reason === 'timeout' ? 'O Guardian não respondeu em 1,5 s.'
      : `Falhou (${t.reason}${t.status ? `, HTTP ${t.status}` : ''}).`;

  return (
    <Shell area="IAX Guardian" onNew={() => void save()} newLabel="Salvar">
      <div className="gd-page">
        <header className="gd-intro">
          <h2><ShieldCheck size={22} />IAX Guardian</h2>
          <p>
            Monitoramento de segurança (blue team) à parte do IAX Funil. O IAX Funil envia eventos para lá (login falho, troca de nível, usuário desativado,
            exportações, uso de IA) e, antes de cada login por senha, pergunta ao Guardian se pode deixar entrar. O Guardian nunca acessa o banco do IAX Funil.
          </p>
          {demo && <p className="gd-error"><CircleAlert size={15} />Entre com uma conta de Proprietário para configurar.</p>}
          {status.data && !status.data.ok && <p className="gd-error"><CircleAlert size={15} />{status.data.error}</p>}
        </header>

        <section className="gd-card">
          <div className="gd-status">
            {configured ? <span className="gd-pill on"><ShieldCheck size={13} />Chave salva {s?.keyHint}</span> : <span className="gd-pill off"><ShieldAlert size={13} />Sem chave configurada</span>}
            {s?.source === 'segredos' && <span className="gd-pill">Usando segredos do Cloudflare</span>}
            {s?.updatedAt && <span className="gd-pill">Salvo em {when(s.updatedAt)}</span>}
          </div>

          <label className="gd-field">
            <span>URL de ingestão</span>
            <input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://iaxguardian.com.br" spellCheck={false} autoComplete="off" />
            <small>Pode colar a URL base do Guardian ou a completa (…/api/public/ingest-event).</small>
          </label>

          <label className="gd-field">
            <span>Chave de API (x-api-key)</span>
            <span className="gd-key">
              <input type={showKey ? 'text' : 'password'} value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={configured ? `•••••••••••••••• ${s?.keyHint ?? ''} (deixe vazio para manter)` : 'Cole a chave criada no Guardian'} spellCheck={false} autoComplete="new-password" />
              <button type="button" onClick={() => setShowKey((v) => !v)} aria-label={showKey ? 'Ocultar chave' : 'Mostrar chave'}>{showKey ? <EyeOff size={16} /> : <Eye size={16} />}</button>
            </span>
            <small>No Guardian: Chave de integração → Chaves por sistema. A chave fica só no servidor e nunca é mostrada de novo.</small>
          </label>

          <label className="gd-field">
            <span>Id da empresa no Guardian (source_company_id)</span>
            <input value={companyId} onChange={(e) => setCompanyId(e.target.value)} placeholder="iax-funil" spellCheck={false} />
          </label>

          <label className="gd-toggle">
            <span><b>Envio de eventos ativo</b><small>Desligado, nenhum evento sai do IAX Funil e o login não consulta o Guardian (nada quebra, só fica em modo silencioso).</small></span>
            <input type="checkbox" checked={eventsEnabled} onChange={(e) => setEventsEnabled(e.target.checked)} />
          </label>

          {test && <p className={`gd-result ${test.ok && test.reason === 'ok' ? 'ok' : 'bad'}`}>{test.ok && test.reason === 'ok' ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}{testText(test)}</p>}

          <div className="gd-actions">
            <Button variant="outline" onClick={() => void runTest()} disabled={!!busy || demo}>{busy === 'test' ? <Loader2 className="animate-spin" size={15} /> : <PlugZap size={15} />}Testar conexão</Button>
            <Button onClick={() => void save()} disabled={!!busy || demo}>{busy === 'save' ? <Loader2 className="animate-spin" size={15} /> : <Save size={15} />}Salvar</Button>
          </div>
        </section>

        <section className="gd-card">
          <div className="gd-card-head">
            <div>
              <h3><Lock size={16} />Decisão no login</h3>
              <p>Antes da senha, o IAX Funil consulta a API de decisão do Guardian (espera até 1,5 s). Se o Guardian não responder, o login segue normalmente.</p>
            </div>
            <Button variant="outline" onClick={() => void runVerify()} disabled={!!busy || demo}>{busy === 'verify' ? <Loader2 className="animate-spin" size={15} /> : <ShieldCheck size={15} />}Verificar</Button>
          </div>

          <label className="gd-toggle">
            <span><b>Bloquear quando o Guardian negar</b><small>Desligado (recomendado no início): só registra quem <i>teria</i> sido bloqueado e deixa entrar. Ligado: mostra “Acesso bloqueado pela segurança”. Clique em Salvar depois de mudar.</small></span>
            <input type="checkbox" checked={enforce} onChange={(e) => setEnforce(e.target.checked)} />
          </label>

          {verify && (
            <p className={`gd-result ${verify.ok && verify.checked ? 'ok' : 'bad'}`}>
              {verify.ok && verify.checked ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
              {!verify.ok ? verify.error : !verify.checked ? 'A API de decisão não respondeu (o login seguiria liberado).' : verify.wouldBlock ? `Respondeu: o seu acesso SERIA bloqueado${verify.reason ? ` (${verify.reason})` : ''}.` : `Respondeu em ${verify.ms} ms: acesso permitido.`}
            </p>
          )}

          <div className="gd-flags-head">
            <span><b>Logins sinalizados</b> últimos 7 dias: {flags.data?.ok ? flags.data.wouldBlock7d : 0} teria(m) bloqueado · {flags.data?.ok ? flags.data.blocked7d : 0} bloqueado(s)</span>
            <button type="button" aria-label="Atualizar" onClick={() => void flags.refetch()}><RefreshCw size={15} className={flags.isFetching ? 'animate-spin' : ''} /></button>
          </div>
          {flags.data && !flags.data.ok ? (
            <p className="gd-empty">{flags.data.error}</p>
          ) : !flags.data?.rows.length ? (
            <p className="gd-empty">Nenhum login sinalizado. Quando o Guardian teria bloqueado (ou bloquear) alguém, aparece aqui com data, e-mail, IP e motivo. Fica guardado por 90 dias.</p>
          ) : (
            <div className="us-table-wrap">
              <table className="us-table">
                <thead><tr><th>Data</th><th>E-mail</th><th>IP</th><th>Resultado</th><th>Motivo</th></tr></thead>
                <tbody>
                  {flags.data.rows.map((r) => (
                    <tr key={r.id}>
                      <td className="us-muted">{when(r.created_at)}</td>
                      <td>{r.email}</td>
                      <td className="us-muted">{r.ip || '—'}</td>
                      <td>{r.blocked ? <span className="gd-pill bad">Bloqueado</span> : <span className="gd-pill warn">Teria bloqueado</span>}</td>
                      <td className="us-muted">{r.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="gd-card">
          <h3><Activity size={16} />Eventos enviados</h3>
          <div className="gd-events">
            {events.map((e) => <span key={e.type} title={e.when}><code>{e.type}</code>{e.when}</span>)}
          </div>
          <p className="gd-note"><ShieldCheck size={14} />Nunca são enviados senhas, textos digitados na IA, conversas, dados de leads ou de chamados.</p>
        </section>
      </div>
    </Shell>
  );
}
