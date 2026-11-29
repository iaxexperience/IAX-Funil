import { createFileRoute } from '@tanstack/react-router';
export const Route = createFileRoute('/api/public/v1/notificacoes')({
  server: { handlers: { GET: async ({ request }) => {
    const api = await import('@/features/support/api.server');
    const auth = await api.authenticate(request);
    if ('response' in auth) return auth.response;
    const query = api.NotificationQuery.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!query.success) return api.apiError(422, 'invalid_query', 'Parâmetros inválidos.', api.zodDetails(query.error));
    try { return api.json(await api.notifications(auth.client, query.data)); }
    catch { return api.apiError(500, 'internal_error', 'Não foi possível consultar as notificações.'); }
  } } },
});
