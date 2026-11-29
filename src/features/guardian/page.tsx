import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, CheckCircle2, CircleAlert, KeyRound, Loader2, PlugZap, ShieldCheck, ShieldAlert, Eye, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSales } from '@/features/sales/data';
import { Shell } from '@/features/sales/shared';
import { guardianStatus, guardianTest, type GuardianTestResult } from './guardian';

const events = [
  { type: 'login_success', when: 'Login aceito na tela de acesso', data: 'usuário, e-mail, IP' },
  { type: 'login_failed', when: 'Senha errada ou login recusado', data: 'e-mail tentado, IP, motivo' },
  { type: 'role_changed', when: 'Novo usuário ou troca de nível de acesso', data: 'quem alterou, usuário alvo, nível anterior e novo' },
  { type: 'member_deactivated', when: 'Usuário desativado em Usuários', data: 'quem desativou, usuário alvo' },
  { type: 'report_exported', when: 'Exportação de relatório em CSV', data: 'usuário, relatório, período' },
  { type: 'ai_prompt', when: 'Uso da IA (triagem de chamado e próximo passo do lead)', data: 'usuário, recurso usado (sem o texto)' },
  { type: 'api_read', when: 'Sistema consulta chamados pela API', data: 'sistema, recurso consultado' },
  { type: 'session_active', when: 'Teste de conexão desta tela', data: 'usuário, IP' },
];

export function GuardianPage() {
  const { demo } = useSales();
  const status = useQuery({ queryKey: ['guardian-status'], enabled: !demo, queryFn: () => guardianStatus(), retry: false });
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<GuardianTestResult | null>(null);
  const s = status.data?.ok ? status.data : null;
  const configured = Boolean(s?.configured);

  async function runTest() {
    setTesting(true);
    setTest(null);
    try {
      setTest(await guardianTest());
    } catch {
      setTest({ ok: false, error: 'Não foi possível testar. Verifique sua sessão.' });
    } finally {
      setTesting(false);
    }
  }

  return (
    <Shell area="IAX Guardian" onNew={() => void runTest()} newLabel="Testar conexão">
      <div className="gd-page">
        <section className={`gd-hero ${configured ? 'on' : 'off'}`}>
          <span className="gd-hero-icon">{configured ? <ShieldCheck size={28} /> : <ShieldAlert size={28} />}</span>
          <div className="gd-hero-text">
            <h2>{demo ? 'Demonstração' : status.isLoading ? 'Verificando conexão…' : configured ? 'IAX Funil conectado ao IAX Guardian' : 'Guardian ainda não conectado'}</h2>
            <p>
              {configured
                ? 'Os eventos de segurança deste sistema são enviados ao Guardian, e o login consulta a API de decisão antes de entrar.'
                : 'Configure a chave de integração do Guardian no servidor para começar a enviar eventos e proteger o login.'}
            </p>
            {s && (
              <div className="gd-chips">
                <span><b>Empresa:</b> {s.companyId}</span>
                <span><b>Endereço:</b> {s.url}</span>
                <span className={s.enforce ? 'enforce' : 'monitor'}>{s.enforce ? <Lock size={12} /> : <Eye size={12} />}{s.enforce ? 'Modo bloquear' : 'Modo só monitorar'}</span>
              </div>
            )}
            {status.data && !status.data.ok && <p className="gd-error">{status.data.error}</p>}
          </div>
          <Button onClick={() => void runTest()} disabled={testing || demo}>{testing ? <Loader2 className="animate-spin" size={15} /> : <PlugZap size={15} />}Testar conexão</Button>
        </section>

        {test && (
          <section className="gd-card">
            <h3><Activity size={16} />Resultado do teste</h3>
            {!test.ok ? (
              <p className="gd-error"><CircleAlert size={15} />{test.error}</p>
            ) : (
              <ul className="gd-results">
                <li className={test.ingest.ok ? 'ok' : 'bad'}>
                  {test.ingest.ok ? <CheckCircle2 size={16} /> : <CircleAlert size={16} />}
                  <span><b>Envio de evento (ingest-event):</b> {test.ingest.ok ? `aceito (HTTP ${test.ingest.status})` : test.ingest.status === 401 ? 'chave recusada (HTTP 401): confira IAX_GUARDIAN_KEY' : test.ingest.status === 400 ? 'campo obrigatório faltando (HTTP 400)' : `falhou (${test.ingest.reason}${test.ingest.status ? `, HTTP ${test.ingest.status}` : ''})`}</span>
                </li>
                <li className={test.decision.checked ? 'ok' : 'bad'}>
                  {test.decision.checked ? <CheckCircle2 size={16} /> : <CircleAlert size={16} />}
                  <span><b>API de decisão:</b> {test.decision.checked ? (test.decision.wouldBlock ? 'respondeu: este acesso SERIA bloqueado' : 'respondeu: acesso permitido') : 'não respondeu (o login segue liberado: falha aberta)'}</span>
                </li>
                <li className="muted"><span>Tempo total: {test.ms} ms</span></li>
              </ul>
            )}
          </section>
        )}

        <div className="gd-grid">
          <section className="gd-card">
            <h3><KeyRound size={16} />Como conectar</h3>
            <ol className="gd-steps">
              <li>No <b>IAX Guardian</b>, abra <b>Chave de integração → Chaves por sistema</b> e crie a chave do sistema <b>IAX Funil</b>.</li>
              <li>No <b>Cloudflare → iax-funil → Configurações → Variáveis e segredos</b>, adicione com tipo <b>Segredo</b>:
                <ul>
                  <li><code>IAX_GUARDIAN_KEY</code> = a chave criada no Guardian</li>
                  <li><code>GUARDIAN_COMPANY_ID</code> = id da empresa no Guardian (opcional, padrão <code>iax-funil</code>)</li>
                  <li><code>GUARDIAN_ENFORCE</code> = <code>true</code> para bloquear de verdade (opcional; sem ele, só monitora)</li>
                </ul>
              </li>
              <li>Clique em <b>Implantar</b> e depois em <b>Testar conexão</b> aqui.</li>
            </ol>
            <p className="gd-note"><ShieldCheck size={14} />O Guardian nunca derruba o IAX Funil: se ele não responder em 1,5 s, o sistema segue normalmente.</p>
          </section>

          <section className="gd-card">
            <h3><Lock size={16} />Proteção do login (API de decisão)</h3>
            <p>Antes de cada login, o IAX Funil pergunta ao Guardian se aquele e-mail e IP podem entrar.</p>
            <ul className="gd-modes">
              <li><Eye size={15} /><span><b>Só monitorar</b> (padrão): o Guardian registra quando <i>teria bloqueado</i>, mas o acesso continua. Use nos primeiros dias para validar.</span></li>
              <li><Lock size={15} /><span><b>Bloquear</b> (<code>GUARDIAN_ENFORCE=true</code>): quando o Guardian negar, a tela mostra “Acesso bloqueado pela segurança”.</span></li>
            </ul>
          </section>
        </div>

        <section className="gd-card">
          <h3><Activity size={16} />Eventos enviados ao Guardian</h3>
          <div className="us-table-wrap">
            <table className="us-table">
              <thead><tr><th>Evento</th><th>Quando</th><th>O que vai junto</th></tr></thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.type}><td><code>{e.type}</code></td><td>{e.when}</td><td className="us-muted">{e.data}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="gd-note"><ShieldCheck size={14} />Nunca são enviados senhas, textos digitados na IA, conversas, dados de leads ou de chamados.</p>
        </section>
      </div>
    </Shell>
  );
}
