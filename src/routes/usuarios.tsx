import { createFileRoute } from "@tanstack/react-router";
import { UsersPage } from "@/features/users/page";
import { meta } from "@/features/sales/model";

export const Route = createFileRoute("/usuarios")({
  head: () => meta("Usuários", "Cadastro de usuários e níveis de acesso da IAX."),
  component: UsersPage,
});
