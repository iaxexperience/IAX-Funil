import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { triageTicketMock, toastSuccessMock } = vi.hoisted(() => ({
  triageTicketMock: vi.fn(),
  toastSuccessMock: vi.fn(),
}));

vi.mock("@/features/sales/data", () => ({
  useSales: () => ({ demo: false }),
}));

vi.mock("@/features/support/triage-ai", () => ({
  triageTicket: triageTicketMock,
}));

vi.mock("sonner", () => ({
  toast: {
    success: toastSuccessMock,
    error: vi.fn(),
  },
}));

import { TriageDialog } from "@/features/support/triage-panel";

describe("TriageDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("classifica a urgência de uma descrição informada pelo atendente e recomenda uma resposta", async () => {
    triageTicketMock.mockResolvedValueOnce({
      ok: true,
      model: "google/gemini-3-flash-preview",
      triage: {
        priority: "urgente",
        urgency_reason: "Todos os recibos estão saindo sem CNPJ e bloqueando a contabilidade.",
        impact: "toda a operação",
        category: "Financeiro/Fiscal",
        summary: "Recibos emitidos sem CNPJ na instituição.",
        suggested_status: "em_andamento",
        response:
          "Olá! Recebemos seu relato sobre os recibos sem CNPJ e já estamos investigando com prioridade. Equipe IAX",
        next_steps: ["Verificar configuração fiscal da instituição"],
        missing_info: ["Exemplo de número de recibo afetado"],
        confidence: "alta",
      },
    });

    const onApply = vi.fn();
    const onClose = vi.fn();

    render(<TriageDialog open onClose={onClose} onApply={onApply} />);

    fireEvent.change(screen.getByLabelText("Sistema"), { target: { value: "pulse-doacoes" } });
    fireEvent.change(screen.getByLabelText("Descrição do chamado"), {
      target: {
        value:
          "Desde hoje cedo os recibos do Pulse Doações saem sem o CNPJ da instituição e a contabilidade não aceita.",
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "Classificar urgência" }));

    await waitFor(() => {
      expect(triageTicketMock).toHaveBeenCalledWith({
        data: {
          description:
            "Desde hoje cedo os recibos do Pulse Doações saem sem o CNPJ da instituição e a contabilidade não aceita.",
          system: "pulse-doacoes",
          ticketId: undefined,
        },
      });
    });

    expect(await screen.findByText("Urgente")).toBeInTheDocument();
    expect(screen.getByText("Recibos emitidos sem CNPJ na instituição.")).toBeInTheDocument();
    expect(
      screen.getByDisplayValue(
        "Olá! Recebemos seu relato sobre os recibos sem CNPJ e já estamos investigando com prioridade. Equipe IAX",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Aplicar no chamado" }));
    expect(onApply).toHaveBeenCalledWith({
      priority: "urgente",
      status: "em_andamento",
      response:
        "Olá! Recebemos seu relato sobre os recibos sem CNPJ e já estamos investigando com prioridade. Equipe IAX",
    });
    expect(onClose).toHaveBeenCalled();
  });
});
