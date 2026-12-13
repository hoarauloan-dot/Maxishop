create table public.customer_orders(
 id uuid primary key default gen_random_uuid(),
 created_at timestamptz not null default now(),
 customer jsonb not null check(jsonb_typeof(customer)='object' and length(customer::text)<=6000),
 items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 100),
 currency text not null default 'eur' check(currency='eur'),
 subtotal_cents bigint not null check(subtotal_cents>=0),
 shipping_cents bigint not null check(shipping_cents>=0),
 import_cost_cents bigint not null check(import_cost_cents>=0),
 total_cents bigint generated always as (subtotal_cents+shipping_cents+import_cost_cents) stored,
 legal_version text not null check(length(legal_version) between 1 and 120),
 accepted_at timestamptz not null,
 payment_status text not null default 'pending' check(payment_status in ('pending','paid','expired','refunded','partially_refunded')),
 fulfillment_status text not null default 'nouvelle' check(fulfillment_status in ('nouvelle','preparation','fournisseur','expediee','livree','annulee')),
 stripe_session_id text unique check(stripe_session_id is null or stripe_session_id like 'cs_live_%'),
 tracking text not null default '' check(length(tracking)<=120),
 note text not null default '' check(length(note)<=1000)
);
alter table public.customer_orders enable row level security;
revoke all on public.customer_orders from public,anon,authenticated;
grant select on public.customer_orders to authenticated;
grant select,insert,update on public.customer_orders to service_role;
create policy customer_orders_admin_read on public.customer_orders for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create table public.test_payment_events(
 event_id text primary key check(event_id ~ '^evt_[A-Za-z0-9_]+$'),
 order_id uuid not null references public.test_orders(id) on delete restrict,
 received_at timestamptz not null default now(),
 event_type text not null check(event_type in ('checkout.session.completed','checkout.session.expired','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed'))
);
alter table public.test_payment_events enable row level security;
revoke all on public.test_payment_events from public,anon,authenticated;
grant select,insert on public.test_payment_events to service_role;
create function public.reconcile_test_payment(p_order uuid,p_session text,p_amount bigint,p_state text,p_event text default null,p_type text default null) returns text language plpgsql security invoker set search_path='' as $$
declare p public.test_payments%rowtype;
begin
if p_session is null or p_session !~ '^cs_test_[A-Za-z0-9_]+$' or p_state is null or p_state not in ('pending','paid','expired') or p_amount is null then raise exception 'Invalid session';end if;
select * into p from public.test_payments where order_id=p_order for update;
if not found then raise exception 'Payment operation not found';end if;
if p.amount_cents<>p_amount or (p.stripe_session_id is not null and p.stripe_session_id<>p_session) then raise exception 'Session mismatch';end if;
if p_event is not null then
 insert into public.test_payment_events(event_id,order_id,event_type) values(p_event,p_order,p_type) on conflict(event_id) do nothing;
 if not found then
 if not exists(select 1 from public.test_payment_events where event_id=p_event and order_id=p_order and event_type=p_type) then raise exception 'Event mismatch';end if;
 return p.payment_status;
 end if;
end if;
update public.test_payments set stripe_session_id=p_session,payment_status=case when p.payment_status='paid' then 'paid' when p_state='paid' then 'paid' when p.payment_status='expired' then 'expired' else p_state end,checked_at=now() where order_id=p_order returning payment_status into p_state;
return p_state;
end;$$;
revoke all on function public.reconcile_test_payment(uuid,text,bigint,text,text,text) from public,anon,authenticated;
grant execute on function public.reconcile_test_payment(uuid,text,bigint,text,text,text) to service_role;