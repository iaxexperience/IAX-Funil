import { useState } from "react";
import { Sparkles, Loader2, Copy, CornerDownLeft, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useSales } from "@/features/sales/data";
import {
  knownSystems,
  priorityLabel,
  statusLabel,
  type Ticket,
  type TicketPriority,
  type TicketStatus,
} from "./model";
import { triageTicket, type Triage } from "./triage-ai";

/** Atendente informa a descrição; a IA classifica a urgência e sugere a resposta. */
export function TriageDialog({
  open,
  onClose,
  ticket,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  ticket?: Ticket | null;
  onApply?: (r: { priority: TicketPriority; status: TicketStatus; response: string }) => void;
}) {
  const { demo } = useSales();
  const [description, setDescription] = useState(
    ticket ? `${ticket.title}\n\n${ticket.description}`.trim() : "",
  );
  const [system, setSystem] = useState(ticket?.system ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ triage: Triage; model: string } | null>(null);
  const [response, setResponse] = useState("");

  async function run() {
    setError("");
    if (description.trim().length < 15) {
      setError("Descreva o problema com pelo menos uma frase.");
      return;
    }
    if (demo) {
      setError(
        "Entre na sua conta para usar a triagem com IA. Na demonstração não há chamadas ao modelo.",
      );
      return;
    }
    setBusy(true);
    try {
      const ticketId = ticket && !ticket.id.startsWith("demo-") ? ticket.id : undefined;
      const res = await triageTicket({ data: { description, system, ticketId } });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setResult({ triage: res.triage, model: res.model });
      setResponse(res.triage.response);
    } catch {
      setError("Não foi possível falar com a IA. Verifique sua sessão e tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  const t = result?.triage;
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent className="ch-triage max-h-[90dvh] overflow-y-auto sm:max-w-[640px]">
        <DialogTitle className="flex items-center gap-2">
          <Sparkles size={18} className="text-primary" />
          Triagem com IA
        </DialogTitle>
        <DialogDescription>
          Informe a descrição do chamado. A IA classifica a urgência e sugere a resposta ao
          solicitante — revise antes de enviar.
        </DialogDescription>

        <label className="field">
          <span>Sistema</span>
          <select
            value={system}
            onChange={(e) => setSystem(e.target.value)}
            disabled={Boolean(ticket)}
          >
            <option value="">Não informado</option>
            {knownSystems.map((k) => (
              <option key={k.system} value={k.system}>
                {k.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Descrição do chamado</span>
          <textarea
            rows={5}
            maxLength={6000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ex.: Desde hoje cedo os recibos do Pulse Doações saem sem o CNPJ da instituição e a contabilidade não aceita…"
          />
        </label>
        {error && (
          <p className="ch-triage-error">
            <AlertTriangle size={15} />
            {error}
          </p>
        )}
        <Button onClick={() => void run()} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" size={15} /> : <Sparkles size={15} />}
          {busy ? "Analisando…" : result ? "Classificar de novo" : "Classificar urgência"}
        </Button>

        {t && (
          <div className="ch-triage-result">
            <div className="ch-triage-badges">
              <span className={`ch-prio ${t.priority === "média" ? "media" : t.priority}`}>
                {priorityLabel[t.priority]}
              </span>
              <span className="ch-tag">{t.category}</span>
              <span className="ch-tag">Impacto: {t.impact}</span>
              <span className="ch-tag">Confiança {t.confidence}</span>
            </div>
            <p className="ch-triage-summary">
              <b>{t.summary}</b>
              <br />
              {t.urgency_reason}
            </p>
            {t.next_steps.length > 0 && (
              <>
                <h4>Passos para o atendente</h4>
                <ul>
                  {t.next_steps.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </>
            )}
            {t.missing_info.length > 0 && (
              <>
                <h4>Falta perguntar</h4>
                <ul>
                  {t.missing_info.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </>
            )}
            <label className="field">
              <span>Resposta sugerida (editável)</span>
              <textarea
                rows={7}
                maxLength={2000}
                value={response}
                onChange={(e) => setResponse(e.target.value)}
              />
            </label>
            <div className="ch-triage-actions">
              <small>
                Status sugerido: {statusLabel[t.suggested_status]} · {result.model}
              </small>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(response)
                    .then(() => toast.success("Resposta copiada."))
                    .catch(() => toast.error("Não foi possível copiar."))
                }
              >
                <Copy size={14} />
                Copiar
              </Button>
              {onApply && (
                <Button
                  size="sm"
                  onClick={() => {
                    onApply({ priority: t.priority, status: t.suggested_status, response });
                    onClose();
                  }}
                >
                  <CornerDownLeft size={14} />
                  Aplicar no chamado
                </Button>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
