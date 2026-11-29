-- =====================================================================
-- IAX Funil · Central de chamados + API para outros sistemas
-- Rode UMA vez no Supabase próprio (pcdtlgslyndwupqegqqv):
--   Supabase → SQL Editor → New query → cole tudo → Run.
-- Pré-requisito: docs/supabase/iax-funil-schema.sql já aplicado (profiles, has_role).
-- Conteúdo idêntico à migração do Lovable (drizzle/migrations/0002_support_tickets_api_notifications.sql).
-- =====================================================================

CREATE TABLE public.api_clients (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), system text NOT NULL UNIQUE CHECK(system ~ '^[a-z0-9][a-z0-9-]{1,39}$'), name text NOT NULL CHECK(char_length(name) BETWEEN 2 AND 120), key_hash text NOT NULL UNIQUE, key_prefix text NOT NULL, active boolean NOT NULL DEFAULT true, created_by uuid REFERENCES public.profiles(id), created_at timestamptz NOT NULL DEFAULT now(), last_used_at timestamptz
);
GRANT SELECT(id,system,name,key_prefix,active,created_by,created_at,last_used_at), INSERT(system,name,key_hash,key_prefix,created_by), UPDATE(active,key_hash,key_prefix) ON public.api_clients TO authenticated;
GRANT ALL ON public.api_clients TO service_role;
ALTER TABLE public.api_clients ENABLE ROW LEVEL SECURITY;
CREATE POLICY api_clients_admin ON public.api_clients FOR ALL TO authenticated USING(public.has_role(auth.uid(),'admin')) WITH CHECK(public.has_role(auth.uid(),'admin') AND created_by=auth.uid());
CREATE SEQUENCE public.ticket_number_seq START 1001;
CREATE TABLE public.tickets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number bigint NOT NULL UNIQUE DEFAULT nextval('public.ticket_number_seq'), system text NOT NULL REFERENCES public.api_clients(system), external_ref text, title text NOT NULL CHECK(char_length(title) BETWEEN 3 AND 200), description text NOT NULL DEFAULT '', category text NOT NULL DEFAULT 'Suporte', priority text NOT NULL DEFAULT 'média' CHECK(priority IN ('baixa','média','alta','urgente')), status text NOT NULL DEFAULT 'aberto' CHECK(status IN ('aberto','em_andamento','aguardando_cliente','resolvido','fechado')), requester_name text NOT NULL DEFAULT '', requester_email text NOT NULL DEFAULT '', requester_phone text NOT NULL DEFAULT '', requester_company text NOT NULL DEFAULT '', metadata jsonb NOT NULL DEFAULT '{}', assigned_to uuid REFERENCES public.profiles(id), first_response_at timestamptz, resolved_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(system,external_ref)
);
GRANT SELECT, UPDATE(status,priority,assigned_to) ON public.tickets TO authenticated;
GRANT ALL ON public.tickets TO service_role;
GRANT USAGE ON SEQUENCE public.ticket_number_seq TO service_role;
ALTER TABLE public.tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY tickets_read ON public.tickets FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin') OR assigned_to=auth.uid());
CREATE POLICY tickets_update ON public.tickets FOR UPDATE TO authenticated USING(public.has_role(auth.uid(),'admin') OR assigned_to=auth.uid()) WITH CHECK(public.has_role(auth.uid(),'admin') OR assigned_to=auth.uid());
CREATE TABLE public.ticket_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE, ticket_id uuid NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE, kind text NOT NULL CHECK(kind IN ('criado','mensagem','status','atribuicao')), author_type text NOT NULL CHECK(author_type IN ('sistema','equipe')), author_id uuid REFERENCES public.profiles(id), author_name text NOT NULL DEFAULT '', body text NOT NULL DEFAULT '', is_public boolean NOT NULL DEFAULT true, from_status text, to_status text, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT(ticket_id,kind,author_type,author_id,author_name,body,is_public) ON public.ticket_events TO authenticated;
GRANT ALL ON public.ticket_events TO service_role;
GRANT USAGE,SELECT ON SEQUENCE public.ticket_events_sequence_seq TO authenticated,service_role;
ALTER TABLE public.ticket_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY events_read ON public.ticket_events FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.tickets t WHERE t.id=ticket_id AND (public.has_role(auth.uid(),'admin') OR t.assigned_to=auth.uid())));
CREATE POLICY events_insert ON public.ticket_events FOR INSERT TO authenticated WITH CHECK(kind='mensagem' AND author_type='equipe' AND author_id=auth.uid() AND char_length(body) BETWEEN 1 AND 10000 AND EXISTS(SELECT 1 FROM public.tickets t WHERE t.id=ticket_id AND t.status<>'fechado' AND (public.has_role(auth.uid(),'admin') OR t.assigned_to=auth.uid())));
CREATE TABLE public.ticket_notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, ticket_id uuid NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE, event_id uuid NOT NULL REFERENCES public.ticket_events(id) ON DELETE CASCADE, read_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,event_id)
);
GRANT SELECT,UPDATE(read_at) ON public.ticket_notifications TO authenticated;
GRANT ALL ON public.ticket_notifications TO service_role;
ALTER TABLE public.ticket_notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY notifications_read ON public.ticket_notifications FOR SELECT TO authenticated USING(user_id=auth.uid() AND EXISTS(SELECT 1 FROM public.tickets t WHERE t.id=ticket_id AND (public.has_role(auth.uid(),'admin') OR t.assigned_to=auth.uid())));
CREATE POLICY notifications_update ON public.ticket_notifications FOR UPDATE TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
CREATE INDEX tickets_system_created ON public.tickets(system,created_at DESC);
CREATE INDEX ticket_events_ticket_created ON public.ticket_events(ticket_id,sequence);
CREATE INDEX notifications_user_unread ON public.ticket_notifications(user_id,created_at DESC) WHERE read_at IS NULL;
CREATE FUNCTION public.support_ticket_touch() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(),'admin') AND NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN RAISE EXCEPTION 'Somente administradores atribuem chamados'; END IF;
 NEW.updated_at:=now();
 IF NEW.status IS DISTINCT FROM OLD.status THEN
  INSERT INTO public.ticket_events(ticket_id,kind,author_type,author_id,from_status,to_status) VALUES(NEW.id,'status',CASE WHEN auth.uid() IS NULL THEN 'sistema' ELSE 'equipe' END,auth.uid(),OLD.status,NEW.status);
  NEW.resolved_at:=CASE WHEN NEW.status IN ('resolvido','fechado') THEN now() ELSE NULL END;
 END IF;
 IF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN INSERT INTO public.ticket_events(ticket_id,kind,author_type,author_id,body,is_public) VALUES(NEW.id,'atribuicao','equipe',auth.uid(),'Responsável atualizado',false); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER support_ticket_touch BEFORE UPDATE ON public.tickets FOR EACH ROW EXECUTE FUNCTION public.support_ticket_touch();
CREATE FUNCTION public.support_event_notify() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.ticket_notifications(user_id,ticket_id,event_id)
 SELECT p.id,NEW.ticket_id,NEW.id FROM public.profiles p JOIN public.tickets t ON t.id=NEW.ticket_id
 WHERE (public.has_role(p.id,'admin') OR p.id=t.assigned_to) AND p.id IS DISTINCT FROM NEW.author_id;
 IF NEW.kind='mensagem' AND NEW.author_type='equipe' AND NEW.is_public THEN UPDATE public.tickets SET first_response_at=coalesce(first_response_at,now()),updated_at=now() WHERE id=NEW.ticket_id; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER support_event_notify AFTER INSERT ON public.ticket_events FOR EACH ROW EXECUTE FUNCTION public.support_event_notify();
CREATE FUNCTION public.support_create_ticket(_system text,_input jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.tickets; was_created boolean:=false;
BEGIN
 INSERT INTO public.tickets(system,external_ref,title,description,category,priority,requester_name,requester_email,requester_phone,requester_company,metadata)
 VALUES(_system,_input->>'external_ref',_input->>'title',coalesce(_input->>'description',''),coalesce(_input->>'category','Suporte'),coalesce(_input->>'priority','média'),coalesce(_input->'requester'->>'name',''),coalesce(_input->'requester'->>'email',''),coalesce(_input->'requester'->>'phone',''),coalesce(_input->'requester'->>'company',''),coalesce(_input->'metadata','{}'))
 ON CONFLICT(system,external_ref) DO NOTHING RETURNING * INTO t;
 IF t.id IS NOT NULL THEN
  was_created:=true;
  INSERT INTO public.ticket_events(ticket_id,kind,author_type,author_name,body) VALUES(t.id,'criado','sistema',t.requester_name,t.description);
 ELSE SELECT * INTO t FROM public.tickets WHERE system=_system AND external_ref=_input->>'external_ref'; END IF;
 RETURN jsonb_build_object('ticket',to_jsonb(t),'created',was_created);
END $$;
REVOKE ALL ON FUNCTION public.support_create_ticket(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.support_create_ticket(text,jsonb) TO service_role;
CREATE FUNCTION public.support_system_message(_system text,_ticket uuid,_body text,_author text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE t public.tickets; e public.ticket_events;
BEGIN
 SELECT * INTO t FROM public.tickets WHERE id=_ticket AND system=_system FOR UPDATE;
 IF t.id IS NULL THEN RAISE EXCEPTION 'ticket_not_found'; END IF;
 IF t.status='fechado' THEN RAISE EXCEPTION 'ticket_closed'; END IF;
 INSERT INTO public.ticket_events(ticket_id,kind,author_type,author_name,body) VALUES(t.id,'mensagem','sistema',_author,_body) RETURNING * INTO e;
 UPDATE public.tickets SET status=CASE WHEN status IN ('aguardando_cliente','resolvido') THEN 'em_andamento' ELSE status END,updated_at=now() WHERE id=t.id;
 RETURN to_jsonb(e);
END $$;
REVOKE ALL ON FUNCTION public.support_system_message(text,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.support_system_message(text,uuid,text,text) TO service_role;

-- Atualiza o cache do PostgREST para a API enxergar as tabelas novas na hora.
NOTIFY pgrst, 'reload schema';
