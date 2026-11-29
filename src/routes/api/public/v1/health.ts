import { createFileRoute } from "@tanstack/react-router";

// GET /api/public/v1/health → verifica o site e faz uma consulta leve no banco.
// Usado pelo ping diário (GitHub Actions) para o Supabase gratuito não pausar por inatividade.
export const Route = createFileRoute("/api/public/v1/health")({
  server: {
    handlers: {
      GET: async () => {
        const headers = { "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" };
        const started = Date.now();
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { error } = await supabaseAdmin.from("profiles").select("id", { count: "exact", head: true });
          if (error) throw new Error(error.code ?? "db_error");
          return new Response(JSON.stringify({ ok: true, db: "ok", ms: Date.now() - started, at: new Date().toISOString() }), { status: 200, headers });
        } catch (error) {
          console.error("[health]", error instanceof Error ? error.message : error);
          return new Response(JSON.stringify({ ok: false, db: "error", at: new Date().toISOString() }), { status: 503, headers });
        }
      },
    },
  },
});
