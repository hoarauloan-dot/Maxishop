-- Live records only. Historic test_* tables are deliberately untouched.
alter table public.customer_orders drop constraint if exists customer_orders_payment_status_check;
alter table public.customer_orders add constraint customer_orders_payment_status_check
 check (payment_status in ('pending','paid','expired','failed','abandoned','refunded','partially_refunded'));

create table public.live_payment_events (
 event_id text primary key check (event_id ~ '^evt_[A-Za-z0-9_]+$'),
 order_id uuid not null references public.customer_orders(id) on delete restrict,
 session_id text not null check (session_id like 'cs_live_%'),
 event_type text not null check (event_type in ('checkout.session.completed','checkout.session.expired','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed')),
 received_at timestamptz not null default now()
);
alter table public.live_payment_events enable row level security;
revoke all on public.live_payment_events from public,anon,authenticated;
grant select,insert on public.live_payment_events to service_role;

create table public.live_document_counter (
 kind text primary key check (kind in ('invoice','credit')),
 last_number bigint not null default 0 check (last_number >= 0)
);
insert into public.live_document_counter(kind) values ('invoice'),('credit');
alter table public.live_document_counter enable row level security;
revoke all on public.live_document_counter from public,anon,authenticated;
grant select,update on public.live_document_counter to service_role;

create table public.live_invoices (
 order_id uuid primary key references public.customer_orders(id) on delete restrict,
 number bigint not null unique check (number > 0),
 issued_at timestamptz not null,
 seller jsonb not null,
 customer jsonb not null,
 items jsonb not null,
 subtotal_cents bigint not null,
 shipping_cents bigint not null,
 import_cost_cents bigint not null,
 total_cents bigint not null check (total_cents > 0),
 currency text not null check (currency='eur'),
 legal_version text not null,
 payment_reference text not null
);
alter table public.live_invoices enable row level security;
revoke all on public.live_invoices from public,anon,authenticated;
grant select,insert on public.live_invoices to service_role;
create policy live_invoices_admin_read on public.live_invoices for select to authenticated
 using (exists(select 1 from public.admins where user_id=(select auth.uid())));
grant select on public.live_invoices to authenticated;

create table public.live_credit_notes (
 id uuid primary key default gen_random_uuid(),
 invoice_order_id uuid not null references public.live_invoices(order_id) on delete restrict,
 number bigint not null unique check(number > 0),
 issued_at timestamptz not null,
 amount_cents bigint not null check(amount_cents > 0),
 reason text not null check(length(btrim(reason)) between 3 and 500),
 stripe_refund_id text not null unique check(stripe_refund_id ~ '^re_[A-Za-z0-9_]+$'),
 seller jsonb not null,
 customer jsonb not null,
 currency text not null default 'eur' check(currency='eur')
);
alter table public.live_credit_notes enable row level security;
revoke all on public.live_credit_notes from public,anon,authenticated;
grant select,insert on public.live_credit_notes to service_role;
create policy live_credits_admin_read on public.live_credit_notes for select to authenticated
 using (exists(select 1 from public.admins where user_id=(select auth.uid())));
grant select on public.live_credit_notes to authenticated;

create table public.live_order_access (
 order_id uuid primary key references public.customer_orders(id) on delete restrict,
 token_hash text not null unique check(token_hash ~ '^[0-9a-f]{64}$'),
 created_at timestamptz not null default now()
);
alter table public.live_order_access enable row level security;
revoke all on public.live_order_access from public,anon,authenticated;
grant select,insert on public.live_order_access to service_role;

create table public.live_notification_jobs (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.customer_orders(id) on delete restrict,
 kind text not null check(kind in ('confirmation','failed','abandoned','shipping','delivery','refund')),
 state text not null default 'queued' check(state in ('queued','claimed','sent','uncertain','failed')),
 created_at timestamptz not null default now(),
 claimed_at timestamptz,
 sent_at timestamptz,
 unique(order_id,kind)
);
alter table public.live_notification_jobs enable row level security;
revoke all on public.live_notification_jobs from public,anon,authenticated;
grant select,insert,update on public.live_notification_jobs to service_role;
create policy live_jobs_admin_read on public.live_notification_jobs for select to authenticated
 using (exists(select 1 from public.admins where user_id=(select auth.uid())));
grant select on public.live_notification_jobs to authenticated;

create function public.lock_live_document() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Document émis immuable'; end; $$;
create trigger invoice_immutable before update or delete on public.live_invoices for each row execute function public.lock_live_document();
create trigger credit_immutable before update or delete on public.live_credit_notes for each row execute function public.lock_live_document();
revoke all on function public.lock_live_document() from public,anon,authenticated;

create function public.issue_live_invoice(p_order uuid) returns bigint
language plpgsql security invoker set search_path='' as $$
declare o public.customer_orders%rowtype; seller jsonb; n bigint;
begin
 select * into o from public.customer_orders where id=p_order for update;
 if not found or o.payment_status not in ('paid','partially_refunded','refunded') or o.stripe_session_id is null then raise exception 'Paiement confirmé nécessaire'; end if;
 select number into n from public.live_invoices where order_id=p_order;
 if found then return n; end if;
 select jsonb_build_object('siren',siren,'siret',siret,'details',details) into seller from public.launch_profile_draft where singleton;
 if seller->>'siret' is null or length(btrim(coalesce(seller->'details'->>'legal_name',''))) = 0
 or length(btrim(coalesce(seller->'details'->>'address',''))) = 0
 or length(btrim(coalesce(seller->'details'->>'email',''))) = 0
 or length(btrim(coalesce(seller->'details'->>'vat',''))) = 0 then
  raise exception 'Identité et régime fiscal du vendeur à valider avant facture';
 end if;
 update public.live_document_counter set last_number=last_number+1 where kind='invoice' returning last_number into n;
 insert into public.live_invoices(order_id,number,issued_at,seller,customer,items,subtotal_cents,shipping_cents,import_cost_cents,total_cents,currency,legal_version,payment_reference)
 values(o.id,n,now(),seller,o.customer,o.items,o.subtotal_cents,o.shipping_cents,o.import_cost_cents,o.total_cents,o.currency,o.legal_version,o.stripe_session_id);
 return n;
end; $$;
revoke all on function public.issue_live_invoice(uuid) from public,anon,authenticated;
grant execute on function public.issue_live_invoice(uuid) to service_role;

create function public.issue_live_credit(p_order uuid,p_amount bigint,p_reason text,p_refund text) returns bigint
language plpgsql security invoker set search_path='' as $$
declare inv public.live_invoices%rowtype; n bigint; issued bigint;
begin
 select * into inv from public.live_invoices where order_id=p_order for update;
 if not found then raise exception 'Facture originale absente'; end if;
 select number into n from public.live_credit_notes where stripe_refund_id=p_refund;
 if found then return n; end if;
 if p_refund !~ '^re_[A-Za-z0-9_]+$' or p_amount is null or p_amount <= 0 or length(btrim(coalesce(p_reason,''))) not between 3 and 500 then raise exception 'Avoir invalide'; end if;
 select coalesce(sum(amount_cents),0) into issued from public.live_credit_notes where invoice_order_id=p_order;
 if p_amount + issued > inv.total_cents then raise exception 'Montant supérieur au solde facturé'; end if;
 update public.live_document_counter set last_number=last_number+1 where kind='credit' returning last_number into n;
 insert into public.live_credit_notes(invoice_order_id,number,issued_at,amount_cents,reason,stripe_refund_id,seller,customer)
 values(p_order,n,now(),p_amount,btrim(p_reason),p_refund,inv.seller,inv.customer);
 return n;
end; $$;
revoke all on function public.issue_live_credit(uuid,bigint,text,text) from public,anon,authenticated;
grant execute on function public.issue_live_credit(uuid,bigint,text,text) to service_role;

create function public.reconcile_live_checkout(p_event text,p_type text,p_order uuid,p_session text,p_amount bigint,p_currency text,p_paid boolean) returns text
language plpgsql security invoker set search_path='' as $$
declare o public.customer_orders%rowtype; next_state text;
begin
 if p_event !~ '^evt_[A-Za-z0-9_]+$' or p_session !~ '^cs_live_[A-Za-z0-9_]+$'
 or p_type not in ('checkout.session.completed','checkout.session.expired','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed') then raise exception 'Événement invalide'; end if;
 select * into o from public.customer_orders where id=p_order for update;
 if not found or o.stripe_session_id is distinct from p_session or o.total_cents is distinct from p_amount or o.currency is distinct from lower(p_currency) then raise exception 'Commande, session ou montant discordant'; end if;
 insert into public.live_payment_events(event_id,order_id,session_id,event_type) values(p_event,p_order,p_session,p_type) on conflict(event_id) do nothing;
 if not found then
  if not exists(select 1 from public.live_payment_events where event_id=p_event and order_id=p_order and session_id=p_session and event_type=p_type) then raise exception 'Identifiant événement réutilisé'; end if;
  return o.payment_status;
 end if;
 next_state:=case when p_type in ('checkout.session.completed','checkout.session.async_payment_succeeded') and p_paid then 'paid'
 when p_type='checkout.session.expired' then 'abandoned'
 when p_type='checkout.session.async_payment_failed' then 'failed' else 'pending' end;
 if o.payment_status in ('paid','partially_refunded','refunded') then return o.payment_status; end if;
 if next_state='pending' and o.payment_status<>'pending' then return o.payment_status; end if;
 update public.customer_orders set payment_status=next_state where id=p_order;
 if next_state in ('paid','failed','abandoned') then
  insert into public.live_notification_jobs(order_id,kind) values(p_order,case next_state when 'paid' then 'confirmation' when 'failed' then 'failed' else 'abandoned' end) on conflict do nothing;
 end if;
 return next_state;
end; $$;
revoke all on function public.reconcile_live_checkout(text,text,uuid,text,bigint,text,boolean) from public,anon,authenticated;
grant execute on function public.reconcile_live_checkout(text,text,uuid,text,bigint,text,boolean) to service_role;

create function public.public_order_progress(p_order uuid,p_token text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare o public.customer_orders%rowtype;
begin
 if p_token is null or p_token !~ '^[0-9a-f]{64}$' or not exists(select 1 from public.live_order_access where order_id=p_order and token_hash=encode(extensions.digest(p_token,'sha256'),'hex')) then return null; end if;
 select * into o from public.customer_orders where id=p_order;
 if not found then return null; end if;
 return jsonb_build_object('reference',o.id,'created_at',o.created_at,'payment_status',o.payment_status,'fulfillment_status',o.fulfillment_status,'tracking',o.tracking,'items',o.items);
end; $$;
revoke all on function public.public_order_progress(uuid,text) from public,anon,authenticated;
grant execute on function public.public_order_progress(uuid,text) to service_role;
