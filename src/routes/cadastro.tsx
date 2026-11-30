import { createFileRoute } from "@tanstack/react-router";
import { AuthScreen } from "@/features/auth/auth-screen";
import { meta } from "@/features/sales/model";

export const Route = createFileRoute("/cadastro")({
  head: () => meta("Criar conta", "Crie sua conta na central comercial IAX."),
  component: () => <AuthScreen initialMode="criar" syncRoute />,
});
