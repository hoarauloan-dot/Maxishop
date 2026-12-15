create table public.live_verified_refunds (
 stripe_refund_id text primary key check(stripe_refund_id ~ '^re_[A-Za-z0-9_]+$'),
 order_id uuid not null references public.customer_orders(id) on delete restrict,
 amount_cents bigint not null check(amount_cents>0),
 state text not null check(state in ('pending','succeeded','failed','canceled')),
 verified_at timestamptz not null default now()
);
create index live_verified_refunds_order_idx on public.live_verified_refunds(order_id);
alter table public.live_verified_refunds enable row level security;
revoke all on public.live_verified_refunds from public,anon,authenticated;
grant select,insert,update on public.live_verified_refunds to service_role;
create policy live_refunds_admin_read on public.live_verified_refunds for select to authenticated
 using(exists(select 1 from public.admins where user_id=(select auth.uid())));
grant select on public.live_verified_refunds to authenticated;

create function public.record_verified_live_refund(p_order uuid,p_refund text,p_amount bigint,p_state text)
returns void language plpgsql security invoker set search_path='' as $$
declare existing public.live_verified_refunds%rowtype; o public.customer_orders%rowtype;
begin
 if p_refund !~ '^re_[A-Za-z0-9_]+$' or p_amount is null or p_amount<=0
 or p_state not in ('pending','succeeded','failed','canceled') then raise exception 'Remboursement invalide';end if;
 select * into o from public.customer_orders where id=p_order for update;
 if not found or o.stripe_session_id is null or o.payment_status not in ('paid','partially_refunded','refunded') or p_amount>o.total_cents then raise exception 'Commande payée absente';end if;
 select * into existing from public.live_verified_refunds where stripe_refund_id=p_refund for update;
 if found and (existing.order_id<>p_order or existing.amount_cents<>p_amount) then raise exception 'Remboursement discordant';end if;
 insert into public.live_verified_refunds(stripe_refund_id,order_id,amount_cents,state)
 values(p_refund,p_order,p_amount,p_state)
 on conflict(stripe_refund_id) do update set
 state=case when public.live_verified_refunds.state in ('succeeded','failed','canceled') and excluded.state='pending' then public.live_verified_refunds.state else excluded.state end,
 verified_at=now();
end;$$;
revoke all on function public.record_verified_live_refund(uuid,text,bigint,text) from public,anon,authenticated;
grant execute on function public.record_verified_live_refund(uuid,text,bigint,text) to service_role;

create or replace function public.issue_live_credit(p_order uuid,p_amount bigint,p_reason text,p_refund text) returns bigint
language plpgsql security invoker set search_path='' as $$
declare inv public.live_invoices%rowtype; n bigint; issued bigint; verified public.live_verified_refunds%rowtype;
begin
 select * into inv from public.live_invoices where order_id=p_order for update;
 if not found then raise exception 'Facture originale absente'; end if;
 select number into n from public.live_credit_notes where stripe_refund_id=p_refund;
 if found then return n; end if;
 select * into verified from public.live_verified_refunds where stripe_refund_id=p_refund and order_id=p_order and state='succeeded' for update;
 if not found or verified.amount_cents<>p_amount then raise exception 'Remboursement Stripe confirmé nécessaire';end if;
 if p_amount is null or p_amount<=0 or length(btrim(coalesce(p_reason,''))) not between 3 and 500 then raise exception 'Avoir invalide'; end if;
 select coalesce(sum(amount_cents),0) into issued from public.live_credit_notes where invoice_order_id=p_order;
 if p_amount+issued>inv.total_cents then raise exception 'Montant supérieur au solde facturé';end if;
 update public.live_document_counter set last_number=last_number+1 where kind='credit' returning last_number into n;
 insert into public.live_credit_notes(invoice_order_id,number,issued_at,amount_cents,reason,stripe_refund_id,seller,customer)
 values(p_order,n,now(),p_amount,btrim(p_reason),p_refund,inv.seller,inv.customer);
 insert into public.live_notification_jobs(order_id,kind) values(p_order,'refund') on conflict do nothing;
 return n;
end;$$;
