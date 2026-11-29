import { createFileRoute } from "@tanstack/react-router";
import { GuardianPage } from "@/features/guardian/page";
import { meta } from "@/features/sales/model";

export const Route = createFileRoute("/guardian")({
  head: () => meta("IAX Guardian", "Conexão do IAX Funil com o IAX Guardian: eventos de segurança e proteção do login."),
  component: GuardianPage,
});
