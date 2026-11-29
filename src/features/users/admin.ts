import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { appRoles, toRole, type AppRole } from './roles';

/* ----------------------------------------------------------------------------------
   Cadastro de usuários (somente o Proprietário). Roda no servidor com a chave de serviço;
   a permissão é conferida aqui, a partir do papel gravado em user_roles.
   ---------------------------------------------------------------------------------- */

export type ManagedUser = {
  id: string;
  email: string;
  name: string;
  role: AppRole;
  active: boolean;
  confirmed: boolean;
  created_at: string;
  last_sign_in_at: string | null;
};
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const BAN_FOREVER = '876000h'; // ~100 anos: desativa o acesso sem apagar o histórico

/** Evento de segurança para o IAX Guardian (nunca falha a operação). */
async function guardian(event: import('@/features/guardian/guardian.server').GuardianEvent) {
  try {
    const { sendGuardianEvent } = await import('@/features/guardian/guardian.server');
    const { getRequest } = await import('@tanstack/react-start/server');
    await sendGuardianEvent(event, getRequest());
  } catch {
    /* o Guardian nunca derruba o sistema */
  }
}

async function admin() {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return supabaseAdmin;
}

async function roleOf(userId: string): Promise<AppRole> {
  const db = await admin();
  const { data } = await db.from('user_roles').select('role').eq('user_id', userId).maybeSingle();
  return toRole(data?.role);
}

async function assertOwner(userId: string) {
  if ((await roleOf(userId)) !== 'admin') throw new Error('Somente o Proprietário pode gerenciar usuários.');
}

async function ownerCount() {
  const db = await admin();
  const { count } = await db.from('user_roles').select('user_id', { count: 'exact', head: true }).eq('role', 'admin');
  return count ?? 0;
}

async function setRole(userId: string, role: AppRole) {
  const db = await admin();
  // O tipo gerado do Supabase ainda não conhece o papel "support": por isso o cast.
  const { error } = await db.from('user_roles').upsert({ user_id: userId, role } as never, { onConflict: 'user_id' });
  if (error) {
    if (/invalid input value for enum/i.test(error.message)) throw new Error('O nível "Chamados e API" ainda não existe no banco. Rode docs/supabase/usuarios-niveis.sql no Supabase.');
    throw new Error(error.message);
  }
}

function friendly(error: unknown) {
  const msg = error instanceof Error ? error.message : String(error);
  if (/already been registered|already exists|duplicate/i.test(msg)) return 'Já existe um usuário com esse e-mail.';
  if (/password/i.test(msg) && /characters|length|weak/i.test(msg)) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (/Somente o Proprietário|ainda não existe no banco/.test(msg)) return msg;
  console.error('[usuarios]', msg);
  return 'Não foi possível concluir. Tente de novo.';
}

export const listUsers = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<Result<{ users: ManagedUser[] }>> => {
    try {
      await assertOwner(context.userId);
      const db = await admin();
      const [{ data: auth, error }, { data: profiles }, { data: roles }] = await Promise.all([
        db.auth.admin.listUsers({ page: 1, perPage: 500 }),
        db.from('profiles').select('id,name'),
        db.from('user_roles').select('user_id,role'),
      ]);
      if (error) throw error;
      const nameOf = new Map((profiles ?? []).map((p) => [p.id, p.name]));
      const roleOfUser = new Map((roles ?? []).map((r) => [r.user_id, toRole(r.role)]));
      const users = auth.users.map((u) => ({
        id: u.id,
        email: u.email ?? '',
        name: nameOf.get(u.id) ?? (u.user_metadata?.['name'] as string | undefined) ?? '',
        role: roleOfUser.get(u.id) ?? 'sales',
        active: !u.banned_until || new Date(u.banned_until).getTime() < Date.now(),
        confirmed: Boolean(u.email_confirmed_at),
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at ?? null,
      }));
      users.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR') || a.email.localeCompare(b.email));
      return { ok: true, users };
    } catch (error) {
      return { ok: false, error: friendly(error) };
    }
  });

const CreateInput = z.object({
  name: z.string().trim().min(2, 'Informe o nome.').max(120),
  email: z.string().trim().toLowerCase().email('E-mail inválido.').max(160),
  password: z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres.').max(72),
  role: z.enum(appRoles),
});

export const createUser = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => CreateInput.parse(data))
  .handler(async ({ data, context }): Promise<Result<{ id: string }>> => {
    try {
      await assertOwner(context.userId);
      const db = await admin();
      const { data: created, error } = await db.auth.admin.createUser({
        email: data.email,
        password: data.password,
        email_confirm: true,
        user_metadata: { name: data.name },
      });
      if (error || !created.user) throw error ?? new Error('Falha ao criar usuário');
      const id = created.user.id;
      const { error: profileError } = await db.from('profiles').upsert({ id, name: data.name }, { onConflict: 'id' });
      if (profileError) throw profileError;
      await setRole(id, data.role);
      await guardian({ event_type: 'role_changed', actor_user_id: context.userId, metadata: { alvo_id: id, alvo_email: data.email, acao: 'novo_usuario', nivel_novo: data.role } });
      return { ok: true, id };
    } catch (error) {
      return { ok: false, error: friendly(error) };
    }
  });

const UpdateInput = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(120).optional(),
  role: z.enum(appRoles).optional(),
  active: z.boolean().optional(),
  password: z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres.').max(72).optional(),
});

export const updateUser = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => UpdateInput.parse(data))
  .handler(async ({ data, context }): Promise<Result> => {
    try {
      await assertOwner(context.userId);
      const self = data.id === context.userId;
      const current = await roleOf(data.id);
      const losingOwner = current === 'admin' && ((data.role && data.role !== 'admin') || data.active === false);
      if (self && losingOwner) return { ok: false, error: 'Você não pode tirar o seu próprio acesso de Proprietário.' };
      if (losingOwner && (await ownerCount()) <= 1) return { ok: false, error: 'O sistema precisa de pelo menos um Proprietário ativo.' };

      const db = await admin();
      if (data.name) {
        const { error } = await db.from('profiles').upsert({ id: data.id, name: data.name }, { onConflict: 'id' });
        if (error) throw error;
      }
      if (data.role && data.role !== current) {
        await setRole(data.id, data.role);
        await guardian({ event_type: 'role_changed', actor_user_id: context.userId, metadata: { alvo_id: data.id, nivel_anterior: current, nivel_novo: data.role } });
      }
      if (data.password || data.active !== undefined) {
        const { error } = await db.auth.admin.updateUserById(data.id, {
          ...(data.password ? { password: data.password } : {}),
          ...(data.active !== undefined ? { ban_duration: data.active ? 'none' : BAN_FOREVER } : {}),
        });
        if (error) throw error;
        if (data.active === false) await guardian({ event_type: 'member_deactivated', actor_user_id: context.userId, metadata: { alvo_id: data.id } });
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, error: friendly(error) };
    }
  });
