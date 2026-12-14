create table public.test_refund_summary(
 order_id uuid primary key references public.test_payments(order_id) on delete restrict,
 refunded_cents bigint not null default 0 check(refunded_cents>=0),
 pending_cents bigint not null default 0 check(pending_cents>=0),
 checked_at timestamptz,
 attempt_started_at timestamptz,
 attempt_amount_cents bigint check(attempt_amount_cents>0),
 stripe_refund_id text unique check(stripe_refund_id is null or stripe_refund_id ~ '^re_[A-Za-z0-9_]+$'),
 attempt_state text not null default 'none' check(attempt_state in ('none','requested','pending','succeeded','failed','canceled','requires_action','unknown'))
);
alter table public.test_refund_summary enable row level security;
revoke all on public.test_refund_summary from public,anon,authenticated;
grant select on public.test_refund_summary to authenticated;
grant select,insert,update on public.test_refund_summary to service_role;
create policy refunds_admin_read on public.test_refund_summary for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create table public.test_mailbox(
 order_id uuid primary key references public.test_payments(order_id) on delete restrict,
 created_at timestamptz not null default now(),
 recipient text not null default 'test@example.com' check(recipient='test@example.com'),
 subject text not null,
 body text not null,
 state text not null default 'preview' check(state='preview')
);
alter table public.test_mailbox enable row level security;
revoke all on public.test_mailbox from public,anon,authenticated;
grant select on public.test_mailbox to authenticated;
grant select,insert on public.test_mailbox to service_role;
create policy mailbox_admin_read on public.test_mailbox for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create function public.queue_test_confirmation() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.payment_status='paid' then
 insert into public.test_mailbox(order_id,subject,body)
 select o.id,'[SIMULATION] MAXI SHOP — commande #'||upper(left(o.id::text,8)),
 'Bonjour Camille Démonstration,'||chr(10)||chr(10)||'Votre paiement de test a été confirmé. Ce message est un aperçu, aucun e-mail n’a été envoyé.'||chr(10)||'Référence : '||o.id::text||chr(10)||coalesce((select string_agg((i->>'qty')||' × '||(i->>'name')||case when coalesce(i->>'size','')<>'' then ' — '||(i->>'size') else '' end,'; ') from jsonb_array_elements(o.items) i),'')||chr(10)||'Total fictif : '||to_char(o.subtotal_cents::numeric/100,'FM9999999990.00')||' EUR'||chr(10)||'Aucune livraison réelle. MAXI SHOP 974.'
 from public.test_orders o join public.test_order_profiles x on x.order_id=o.id where o.id=new.order_id on conflict(order_id) do nothing;
 end if;
 return new;
end;$$;
revoke all on function public.queue_test_confirmation() from public,anon,authenticated;
grant execute on function public.queue_test_confirmation() to service_role;
create trigger test_confirmation_after_payment after insert or update of payment_status on public.test_payments for each row execute function public.queue_test_confirmation();
-- Rattrapage des commandes de démonstration déjà payées, sans émission d'e-mail.
update public.test_payments p set payment_status=p.payment_status where p.payment_status='paid' and exists(select 1 from public.test_order_profiles x where x.order_id=p.order_id);
create table public.launch_checklist(
 item text primary key,
 completed boolean not null default false,
 note text not null default '' check(length(note)<=1000)
);
alter table public.launch_checklist enable row level security;
revoke all on public.launch_checklist from public,anon,authenticated;
grant select on public.launch_checklist to authenticated;
create policy launch_admin_read on public.launch_checklist for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
insert into public.launch_checklist(item,note) values
 ('Identité professionnelle et SIRET','À fournir et vérifier'),
 ('Provenance et authenticité','Justificatifs fournisseurs et droits de revente à vérifier'),
 ('Livraison, taxes et retours','Tarifs définitifs, délais et obligations à valider'),
 ('CGV, mentions légales et confidentialité','Textes définitifs et médiateur à valider'),
 ('Stock et commande réelle','Réservation de stock, prix finaux et réception sécurisée à finaliser'),
 ('Stripe production','Compte et secrets distincts ; activation explicite nécessaire'),
 ('E-mails transactionnels','Adresse expéditeur et service d’envoi à configurer'),
 ('Sécurité et tests de production','Vérifications avant ouverture');