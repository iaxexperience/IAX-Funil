/* Cálculos dos relatórios (funções puras, seguras para navegador e testes). */
import { stages } from '@/features/sales/model';
import type { Activity, Lead } from '@/features/sales/model';
import { channelLabel, knownSystems, priorityLabel, statusLabel, ticketOrigin, ticketPriorities, ticketStatuses, type Ticket } from '@/features/support/model';

export const periods = [
  { id: '7', label: '7 dias', days: 7 },
  { id: '30', label: '30 dias', days: 30 },
  { id: '90', label: '90 dias', days: 90 },
  { id: '365', label: '12 meses', days: 365 },
  { id: 'tudo', label: 'Tudo', days: 0 },
] as const;
export type PeriodId = (typeof periods)[number]['id'];

export type Row = { key: string; label: string; value: number; hint?: string };
export type DayPoint = { date: string; value: number };

const DAY = 86_400_000;

export function periodStart(period: PeriodId, now = Date.now()) {
  const days = periods.find((p) => p.id === period)?.days ?? 30;
  return days ? new Date(now - days * DAY) : null;
}
export const inPeriod = (iso: string | null | undefined, start: Date | null) => Boolean(iso) && (!start || new Date(iso!).getTime() >= start.getTime());

function countBy<T>(items: T[], key: (t: T) => string, labels?: Record<string, string>, order?: readonly string[]): Row[] {
  const map = new Map<string, number>();
  for (const it of items) map.set(key(it), (map.get(key(it)) ?? 0) + 1);
  const rows = [...map.entries()].map(([k, v]) => ({ key: k, label: labels?.[k] ?? (k || 'Não informado'), value: v }));
  if (order) {
    const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length);
    for (const k of order) if (!map.has(k)) rows.push({ key: k, label: labels?.[k] ?? k, value: 0 });
    return rows.sort((a, b) => rank(a.key) - rank(b.key));
  }
  return rows.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'pt-BR'));
}

/** Série diária (preenche dias sem registro com zero). Para "Tudo", começa no registro mais antigo, até 365 dias. */
export function perDay(dates: string[], start: Date | null, now = Date.now()): DayPoint[] {
  const valid = dates.map((d) => new Date(d)).filter((d) => !Number.isNaN(d.getTime()) && d.getTime() <= now);
  const first = start ?? (valid.length ? new Date(Math.max(Math.min(...valid.map((d) => d.getTime())), now - 364 * DAY)) : new Date(now - 29 * DAY));
  const key = (d: Date) => d.toLocaleDateString('sv-SE'); // AAAA-MM-DD no fuso local
  const counts = new Map<string, number>();
  for (const d of valid) if (d >= first) counts.set(key(d), (counts.get(key(d)) ?? 0) + 1);
  const out: DayPoint[] = [];
  for (let t = new Date(first.getFullYear(), first.getMonth(), first.getDate()).getTime(); t <= now; t += DAY) {
    const k = key(new Date(t));
    if (out.at(-1)?.date !== k) out.push({ date: k, value: counts.get(k) ?? 0 });
  }
  return out;
}

export const pct = (part: number, total: number) => (total ? Math.round((part / total) * 1000) / 10 : 0);
export const fmtPct = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

export function fmtDuration(minutes: number | null) {
  if (minutes === null || !Number.isFinite(minutes)) return '—';
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))} min`;
  const hours = minutes / 60;
  if (hours < 24) return `${Math.floor(hours)} h ${Math.round(minutes % 60)} min`;
  return `${(hours / 24).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dias`;
}
const avg = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null);
const minutesBetween = (a: string, b: string) => (new Date(b).getTime() - new Date(a).getTime()) / 60_000;

type Owner = { id: string; name: string };
const ownerName = (owners: Owner[], id: string | null) => (id ? (owners.find((o) => o.id === id)?.name ?? 'Sem nome') : 'Sem responsável');

// ------------------------------------------------------------------ Funil
export const WON = 7;
export const LOST = 8;

export function funnelReport(allLeads: Lead[], owners: Owner[], start: Date | null, ownerId?: string) {
  const leads = allLeads.filter((l) => inPeriod(l.created_at, start) && (!ownerId || l.owner_id === ownerId));
  const won = leads.filter((l) => l.stage === WON).length;
  const lost = leads.filter((l) => l.stage === LOST).length;
  const open = leads.length - won - lost;
  const stageLabels = Object.fromEntries(stages.map((s, i) => [String(i), s]));
  const byStage = countBy(leads, (l) => String(l.stage), stageLabels, stages.map((_, i) => String(i)));
  // Quantos chegaram pelo menos até cada etapa (perdidos não contam como avanço).
  const reached = stages.slice(0, WON + 1).map((s, i) => ({ key: String(i), label: s, value: leads.filter((l) => l.stage !== LOST && l.stage >= i).length }));
  const owner = [...new Set(leads.map((l) => l.owner_id ?? ''))].map((id) => {
    const mine = leads.filter((l) => (l.owner_id ?? '') === id);
    const w = mine.filter((l) => l.stage === WON).length;
    return { key: id || 'none', label: ownerName(owners, id || null), value: mine.length, won: w, rate: pct(w, mine.length) };
  }).sort((a, b) => b.won - a.won || b.value - a.value);
  return {
    total: leads.length, won, lost, open,
    conversion: pct(won, leads.length),
    byStage, reached,
    bySource: countBy(leads, (l) => l.source),
    byChannel: countBy(leads, (l) => l.channel),
    byOwner: owner,
    perDay: perDay(leads.map((l) => l.created_at), start),
    rows: leads,
  };
}

// ------------------------------------------------------------------ Agenda
export function agendaReport(allActivities: Activity[], owners: Owner[], start: Date | null, ownerId?: string, now = Date.now()) {
  const acts = allActivities.filter((a) => inPeriod(a.due_at, start) && (!ownerId || a.owner_id === ownerId));
  const done = acts.filter((a) => a.status === 'concluída').length;
  const pending = acts.filter((a) => a.status === 'pendente');
  const overdue = pending.filter((a) => new Date(a.due_at).getTime() < now).length;
  const owner = [...new Set(acts.map((a) => a.owner_id ?? ''))].map((id) => {
    const mine = acts.filter((a) => (a.owner_id ?? '') === id);
    const d = mine.filter((a) => a.status === 'concluída').length;
    return { key: id || 'none', label: ownerName(owners, id || null), value: mine.length, done: d, overdue: mine.filter((a) => a.status === 'pendente' && new Date(a.due_at).getTime() < now).length, rate: pct(d, mine.length) };
  }).sort((a, b) => b.value - a.value);
  return {
    total: acts.length, done, pending: pending.length, overdue,
    completion: pct(done, acts.length),
    byType: countBy(acts, (a) => a.type),
    byStatus: countBy(acts, (a) => (a.status === 'pendente' && new Date(a.due_at).getTime() < now ? 'atrasada' : a.status), { pendente: 'Pendente', 'concluída': 'Concluída', atrasada: 'Atrasada', cancelada: 'Cancelada' }),
    byOwner: owner,
    perDay: perDay(acts.map((a) => a.due_at).filter((d) => new Date(d).getTime() <= now), start, now),
    rows: acts,
  };
}

// ------------------------------------------------------------------ Chamados
const systemLabels = Object.fromEntries(knownSystems.map((k) => [k.system, k.name]));

export function ticketsReport(allTickets: Ticket[], owners: Owner[], start: Date | null, ownerId?: string) {
  const tickets = allTickets.filter((t) => inPeriod(t.created_at, start) && (!ownerId || t.assigned_to === ownerId));
  const openStatuses = ['aberto', 'em_andamento', 'aguardando_cliente', 'parcial', 'reprovado'];
  const firstResponse = avg(tickets.filter((t) => t.first_response_at).map((t) => minutesBetween(t.created_at, t.first_response_at!)));
  const resolution = avg(tickets.filter((t) => t.resolved_at).map((t) => minutesBetween(t.created_at, t.resolved_at!)));
  const resolved = tickets.filter((t) => t.status === 'resolvido' || t.status === 'fechado').length;
  return {
    total: tickets.length,
    open: tickets.filter((t) => openStatuses.includes(t.status)).length,
    resolved,
    resolutionRate: pct(resolved, tickets.length),
    urgentOpen: tickets.filter((t) => t.priority === 'urgente' && openStatuses.includes(t.status)).length,
    firstResponse, resolution,
    withoutResponse: tickets.filter((t) => !t.first_response_at && openStatuses.includes(t.status)).length,
    byStatus: countBy(tickets, (t) => t.status, statusLabel, ticketStatuses),
    byPriority: countBy(tickets, (t) => t.priority, priorityLabel, [...ticketPriorities].reverse()),
    bySystem: countBy(tickets, (t) => t.system, systemLabels),
    byOrigin: countBy(tickets, (t) => ticketOrigin(t.metadata).channel, channelLabel),
    byOwner: countBy(tickets, (t) => t.assigned_to ?? '', Object.fromEntries([['', 'Sem responsável'], ...owners.map((o) => [o.id, o.name])])),
    perDay: perDay(tickets.map((t) => t.created_at), start),
    rows: tickets,
  };
}

// ------------------------------------------------------------------ CSV
export function toCsv(header: string[], rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // ";" e BOM: abre certo no Excel em português.
  return '﻿' + [header, ...rows].map((r) => r.map(cell).join(';')).join('\r\n');
}

export function downloadCsv(filename: string, csv: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
