import { createFileRoute } from "@tanstack/react-router";
import { AuthScreen } from "@/features/auth/auth-screen";
import { meta } from "@/features/sales/model";

export const Route = createFileRoute("/login")({
  head: () => meta("Entrar", "Acesse sua conta na central comercial IAX."),
  component: () => <AuthScreen initialMode="entrar" syncRoute />,
});
