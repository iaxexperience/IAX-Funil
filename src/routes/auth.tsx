import { createFileRoute } from "@tanstack/react-router";
import { AuthScreen } from "@/features/auth/auth-screen";
import { meta } from "@/features/sales/model";

export const Route = createFileRoute("/auth")({
  head: () => meta("Entrar", "Acesso à central comercial IAX."),
  component: () => <AuthScreen />,
});
