import { describe, expect, it } from "vitest";
import { agendaReport, fmtDuration, funnelReport, perDay, ticketsReport, toCsv } from "@/features/reports/metrics";
import type { Activity, Lead } from "@/features/sales/model";
import type { Ticket } from "@/features/support/model";

const now = new Date("2026-11-29T12:00:00").getTime();
const iso = (daysAgo: number) => new Date(now - daysAgo * 86_400_000).toISOString();
const lead = (stage: number, daysAgo: number, owner = "u1") => ({ id: `${stage}-${daysAgo}`, stage, created_at: iso(daysAgo), owner_id: owner, source: "Instagram", channel: "WhatsApp" }) as unknown as Lead;

describe("relatórios", () => {
  it("calcula conversão e funil acumulado sem contar perdidos", () => {
    const r = funnelReport([lead(7, 1), lead(3, 2), lead(8, 3), lead(0, 40)], [{ id: "u1", name: "Ana" }], new Date(now - 30 * 86_400_000));
    expect(r.total).toBe(3);
    expect(r.won).toBe(1);
    expect(r.conversion).toBeCloseTo(33.3, 1);
    expect(r.reached[0]?.value).toBe(2); // ganho + qualificado; o perdido não conta
    expect(r.reached[7]?.value).toBe(1);
  });

  it("separa atividades atrasadas das pendentes", () => {
    const acts = [
      { id: "a", status: "pendente", due_at: iso(1), type: "Ligação", owner_id: "u1" },
      { id: "b", status: "concluída", due_at: iso(2), type: "Ligação", owner_id: "u1" },
      { id: "c", status: "pendente", due_at: iso(-2), type: "Tarefa interna", owner_id: "u1" },
    ] as unknown as Activity[];
    const r = agendaReport(acts, [], null, undefined, now);
    expect(r.overdue).toBe(1);
    expect(r.completion).toBeCloseTo(33.3, 1);
  });

  it("calcula tempo médio de primeira resposta dos chamados", () => {
    const t = { id: "t", number: 1, system: "findflow", status: "resolvido", priority: "alta", created_at: "2026-11-29T10:00:00Z", first_response_at: "2026-11-29T10:30:00Z", resolved_at: "2026-11-29T12:00:00Z", metadata: { origem: "leo" }, assigned_to: null } as unknown as Ticket;
    const r = ticketsReport([t], [], null);
    expect(fmtDuration(r.firstResponse)).toBe("30 min");
    expect(r.byOrigin[0]?.label).toBe("Leo · IA");
  });

  it("preenche dias sem registro e gera CSV para Excel", () => {
    const points = perDay([iso(0), iso(0), iso(2)], new Date(now - 3 * 86_400_000), now);
    expect(points.reduce((a, p) => a + p.value, 0)).toBe(3);
    expect(points.some((p) => p.value === 0)).toBe(true);
    expect(toCsv(["a", "b"], [["x;y", 1]])).toBe('\uFEFFa;b\r\n"x;y";1');
  });
});
