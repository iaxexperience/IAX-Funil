/* Níveis de acesso da IAX (seguro para navegador e servidor). */

export const appRoles = ['admin', 'sales', 'support'] as const;
export type AppRole = (typeof appRoles)[number];

export const roleLabel: Record<AppRole, string> = {
  admin: 'Proprietário',
  sales: 'Funil de vendas',
  support: 'Chamados e API',
};

export const roleDescription: Record<AppRole, string> = {
  admin: 'Acesso total: vendas, chamados, API, integrações e cadastro de usuários.',
  sales: 'Conversas, CRM, funil, agenda e integrações de WhatsApp e Instagram.',
  support: 'Central de chamados, triagem com IA e API de chamados (chaves dos sistemas).',
};

export type ShellArea = 'Inbox' | 'CRM' | 'Funil' | 'Agenda' | 'Chamados' | 'API de chamados' | 'Integrações' | 'Usuários' | 'Relatórios' | 'IAX Guardian';

/** Quais níveis podem abrir cada área do sistema. */
export const areaRoles: Record<ShellArea, readonly AppRole[]> = {
  Inbox: ['admin', 'sales'],
  CRM: ['admin', 'sales'],
  Funil: ['admin', 'sales'],
  Agenda: ['admin', 'sales'],
  Integrações: ['admin', 'sales'],
  Chamados: ['admin', 'support'],
  'API de chamados': ['admin', 'support'],
  Usuários: ['admin'],
  Relatórios: ['admin', 'sales', 'support'],
  'IAX Guardian': ['admin'],
};

export const canAccess = (role: AppRole, area: ShellArea) => areaRoles[area].includes(role);

/** Tela inicial de cada nível. */
export const homeFor = (role: AppRole) => (role === 'support' ? '/chamados' : '/inbox');

export const toRole = (value: unknown): AppRole => ((appRoles as readonly string[]).includes(String(value)) ? (value as AppRole) : 'sales');
