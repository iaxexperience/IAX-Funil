import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Ban, CheckCircle2, Crown, Headset, KeyRound, Loader2, Pencil, Search, TrendingUp, UserPlus, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useSales } from '@/features/sales/data';
import { supabase } from '@/integrations/supabase/client';
import { Shell, Avatar } from '@/features/sales/shared';
import { createUser, listUsers, updateUser, type ManagedUser } from './admin';
import { appRoles, roleDescription, roleLabel, toRole, type AppRole } from './roles';

const roleIcon = { admin: Crown, sales: TrendingUp, support: Headset } as const;
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : 'Nunca');

function demoUsers(profiles: { id: string; name: string }[]): ManagedUser[] {
  const roles: AppRole[] = ['admin', 'sales', 'support', 'sales'];
  return profiles.map((p, i) => ({
    id: p.id, email: `${p.name.split(' ')[0]?.toLowerCase() ?? 'usuario'}@iax.info`, name: p.name, role: roles[i % roles.length]!,
    active: true, confirmed: true, created_at: new Date(Date.now() - (i + 3) * 86_400_000).toISOString(), last_sign_in_at: new Date(Date.now() - i * 3_600_000).toISOString(),
  }));
}

function RoleBadge({ role }: { role: AppRole }) {
  const Icon = roleIcon[role];
  return <span className={`us-role ${role}`}><Icon size={12} />{roleLabel[role]}</span>;
}

export function UsersPage() {
  const { demo, profiles, user } = useSales();
  const queryClient = useQueryClient();
  const [demoList, setDemoList] = useState<ManagedUser[]>(() => demoUsers(profiles));
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<AppRole | ''>('');
  const [editing, setEditing] = useState<ManagedUser | 'new' | null>(null);

  // Lista completa (com e-mail e último acesso) vem do servidor; sem nova tentativa para não ficar "procurando".
  const query = useQuery({ queryKey: ['managed-users'], enabled: !demo, queryFn: () => listUsers(), retry: false, staleTime: 30_000 });
  // Enquanto isso (ou se o servidor falhar), mostra na hora o que o navegador já tem: nomes e níveis.
  const rolesQuery = useQuery({
    queryKey: ['user-roles-basic'],
    enabled: !demo,
    staleTime: 30_000,
    queryFn: async () => {
      const r = await supabase.from('user_roles').select('user_id,role');
      if (r.error) throw r.error;
      return r.data ?? [];
    },
  });
  const basic: ManagedUser[] = useMemo(() => {
    const roleBy = new Map((rolesQuery.data ?? []).map((r) => [r.user_id, toRole(r.role)]));
    return profiles.map((p) => ({ id: p.id, email: p.id === user?.id ? (user?.email ?? '') : '', name: p.name, role: roleBy.get(p.id) ?? 'sales', active: true, confirmed: true, created_at: '', last_sign_in_at: null }));
  }, [profiles, rolesQuery.data, user]);
  const serverOk = Boolean(query.data?.ok);
  const list = demo ? demoList : query.data?.ok ? query.data.users : basic;
  const serverError = !demo && !query.isLoading && !serverOk ? (query.data && !query.data.ok ? query.data.error : 'O servidor não respondeu.') : '';

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return list.filter((u) => (!filter || u.role === filter) && (!term || `${u.name} ${u.email}`.toLowerCase().includes(term)));
  }, [list, q, filter]);
  const counts = useMemo(() => Object.fromEntries(appRoles.map((r) => [r, list.filter((u) => u.role === r && u.active).length])) as Record<AppRole, number>, [list]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['managed-users'] });

  async function toggleActive(u: ManagedUser) {
    if (demo) { setDemoList((l) => l.map((x) => (x.id === u.id ? { ...x, active: !x.active } : x))); return; }
    const res = await updateUser({ data: { id: u.id, active: !u.active } });
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(u.active ? 'Acesso desativado.' : 'Acesso reativado.');
    await refresh();
  }

  return (
    <Shell area="Usuários" onNew={() => setEditing('new')} newLabel="Novo usuário">
      <div className="us-page">
        <div className="us-levels">
          {appRoles.map((r) => {
            const Icon = roleIcon[r];
            return (
              <button key={r} type="button" className={`us-level ${r} ${filter === r ? 'on' : ''}`} onClick={() => setFilter(filter === r ? '' : r)}>
                <span className="us-level-icon"><Icon size={18} /></span>
                <span className="us-level-text"><b>{roleLabel[r]}</b><small>{roleDescription[r]}</small></span>
                <strong>{counts[r]}</strong>
              </button>
            );
          })}
        </div>

        <section className="us-card">
          <header className="us-toolbar">
            <label className="ch-search"><Search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome ou e-mail" /></label>
            <Button size="sm" onClick={() => setEditing('new')}><UserPlus size={15} />Novo usuário</Button>
          </header>

          {!demo && query.isLoading && <p className="us-note"><Loader2 className="animate-spin" size={14} />Carregando e-mails e último acesso…</p>}
          {serverError && (
            <div className="us-note warn">
              <Ban size={14} />
              <span><b>Mostrando só nomes e níveis.</b> {serverError} E-mails, último acesso, criar e editar usuários dependem dos segredos do servidor no Cloudflare (SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY e SUPABASE_SERVICE_ROLE_KEY, com tipo <i>Segredo</i>).</span>
              <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Tentar de novo</Button>
            </div>
          )}
          {!filtered.length ? (
            <div className="ch-empty"><Users /><strong>Nenhum usuário encontrado</strong></div>
          ) : (
            <div className="us-table-wrap">
              <table className="us-table">
                <thead><tr><th>Usuário</th><th>Nível</th><th>Situação</th><th>Último acesso</th><th /></tr></thead>
                <tbody>
                  {filtered.map((u) => (
                    <tr key={u.id} className={u.active ? '' : 'inactive'}>
                      <td>
                        <div className="us-user"><Avatar name={u.name || u.email} small /><span><b>{u.name || 'Sem nome'}{u.id === user?.id && <em> (você)</em>}</b><small>{u.email || (serverOk ? '' : 'e-mail aparece com o servidor configurado')}</small></span></div>
                      </td>
                      <td><RoleBadge role={u.role} /></td>
                      <td>{u.active ? <span className="us-status on"><CheckCircle2 size={13} />Ativo</span> : <span className="us-status off"><Ban size={13} />Desativado</span>}</td>
                      <td className="us-muted">{demo || serverOk ? when(u.last_sign_in_at) : '—'}</td>
                      <td>
                        <div className="us-actions">
                          <Button size="icon" variant="ghost" title="Editar" aria-label={`Editar ${u.name}`} onClick={() => setEditing(u)}><Pencil size={15} /></Button>
                          {u.id !== user?.id && (
                            <Button size="icon" variant="ghost" title={u.active ? 'Desativar acesso' : 'Reativar acesso'} aria-label={u.active ? 'Desativar acesso' : 'Reativar acesso'} onClick={() => void toggleActive(u)}>
                              {u.active ? <Ban size={15} /> : <CheckCircle2 size={15} />}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {editing && (
        <UserDialog
          target={editing === 'new' ? null : editing}
          self={editing !== 'new' && editing.id === user?.id}
          onClose={() => setEditing(null)}
          onSaved={async (patch) => {
            if (demo) {
              setDemoList((l) => (patch.id ? l.map((x) => (x.id === patch.id ? { ...x, ...patch } : x)) : [...l, { id: crypto.randomUUID(), active: true, confirmed: true, created_at: new Date().toISOString(), last_sign_in_at: null, email: '', name: '', role: 'sales', ...patch }]));
              toast('Alteração feita só na demonstração.');
            } else await refresh();
          }}
        />
      )}
    </Shell>
  );
}

function UserDialog({ target, self, onClose, onSaved }: { target: ManagedUser | null; self: boolean; onClose: () => void; onSaved: (patch: Partial<ManagedUser>) => Promise<void> }) {
  const { demo } = useSales();
  const [role, setRole] = useState<AppRole>(target?.role ?? 'sales');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isNew = !target;

  async function submit(form: HTMLFormElement) {
    setError('');
    const fd = new FormData(form);
    const name = String(fd.get('name') ?? '').trim();
    const email = String(fd.get('email') ?? '').trim();
    const password = String(fd.get('password') ?? '');
    if (name.length < 2) return setError('Informe o nome.');
    if (isNew && !/^\S+@\S+\.\S+$/.test(email)) return setError('E-mail inválido.');
    if ((isNew || password) && password.length < 8) return setError('A senha precisa ter pelo menos 8 caracteres.');
    setBusy(true);
    try {
      if (demo) {
        await onSaved(isNew ? { name, email, role } : { id: target.id, name, role });
        onClose();
        return;
      }
      const res = isNew
        ? await createUser({ data: { name, email, password, role } })
        : await updateUser({ data: { id: target.id, name, ...(role !== target.role ? { role } : {}), ...(password ? { password } : {}) } });
      if (!res.ok) return setError(res.error);
      toast.success(isNew ? `Usuário ${name} criado.` : 'Usuário atualizado.');
      await onSaved({});
      onClose();
    } catch {
      setError('Não foi possível salvar. Verifique sua sessão e tente de novo.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="ch-triage max-h-[90dvh] overflow-y-auto sm:max-w-[560px]">
        <DialogTitle className="flex items-center gap-2">{isNew ? <UserPlus size={18} className="text-primary" /> : <Pencil size={18} className="text-primary" />}{isNew ? 'Novo usuário' : `Editar ${target.name || target.email}`}</DialogTitle>
        <DialogDescription>{isNew ? 'O usuário entra com o e-mail e a senha inicial definidos aqui. Peça para trocar a senha no primeiro acesso.' : target.email}</DialogDescription>
        <form className="us-form" autoComplete="off" onSubmit={(e) => { e.preventDefault(); void submit(e.currentTarget); }}>
          <label className="field"><span>Nome</span><input name="name" defaultValue={target?.name ?? ''} required minLength={2} maxLength={120} /></label>
          {isNew && <label className="field"><span>E-mail</span><input name="email" type="email" required maxLength={160} autoComplete="off" /></label>}
          <label className="field"><span>{isNew ? 'Senha inicial' : 'Nova senha (deixe em branco para manter)'}</span><input name="password" type="password" minLength={8} maxLength={72} required={isNew} autoComplete="new-password" /></label>

          <fieldset className="us-role-pick" disabled={self}>
            <legend>Nível de acesso</legend>
            {appRoles.map((r) => {
              const Icon = roleIcon[r];
              return (
                <label key={r} className={`us-role-option ${role === r ? 'on' : ''}`}>
                  <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} />
                  <Icon size={18} />
                  <span><b>{roleLabel[r]}</b><small>{roleDescription[r]}</small></span>
                </label>
              );
            })}
            {self && <small className="us-muted">Você não pode mudar o seu próprio nível.</small>}
          </fieldset>

          {error && <p className="ch-triage-error">{error}</p>}
          <div className="ch-new-actions">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" size={15} /> : isNew ? <UserPlus size={15} /> : <KeyRound size={15} />}{busy ? 'Salvando…' : isNew ? 'Criar usuário' : 'Salvar'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
