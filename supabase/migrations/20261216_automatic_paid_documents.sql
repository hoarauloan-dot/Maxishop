-- Issue immutable invoice and credit snapshots in the same transaction as verified Stripe reconciliation.
create or replace function public.reconcile_live_checkout(p_event text,p_type text,p_order uuid,p_session text,p_amount bigint,p_currency text,p_paid boolean) returns text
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
  if o.payment_status in ('paid','partially_refunded','refunded') then perform public.issue_live_invoice(p_order); end if;
  return o.payment_status;
 end if;
 next_state:=case when p_type in ('checkout.session.completed','checkout.session.async_payment_succeeded') and p_paid then 'paid'
 when p_type='checkout.session.expired' then 'abandoned'
 when p_type='checkout.session.async_payment_failed' then 'failed' else 'pending' end;
 if o.payment_status in ('paid','partially_refunded','refunded') then return o.payment_status; end if;
 if next_state='pending' and o.payment_status<>'pending' then return o.payment_status; end if;
 update public.customer_orders set payment_status=next_state where id=p_order;
 if next_state='paid' then perform public.issue_live_invoice(p_order); end if;
 if next_state in ('paid','failed','abandoned') then
  insert into public.live_notification_jobs(order_id,kind) values(p_order,case next_state when 'paid' then 'confirmation' when 'failed' then 'failed' else 'abandoned' end) on conflict do nothing;
 end if;
 return next_state;
end; $$;

create or replace function public.record_verified_live_refund(p_order uuid,p_refund text,p_amount bigint,p_state text)
returns void language plpgsql security invoker set search_path='' as $$
declare existing public.live_verified_refunds%rowtype; o public.customer_orders%rowtype; refunded bigint;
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
 select coalesce(sum(amount_cents),0) into refunded from public.live_verified_refunds where order_id=p_order and state='succeeded';
 if refunded>o.total_cents then raise exception 'Remboursements supérieurs au paiement';end if;
 update public.customer_orders set payment_status=case when refunded=0 then 'paid' when refunded=o.total_cents then 'refunded' else 'partially_refunded' end where id=p_order;
 if p_state='succeeded' then perform public.issue_live_credit(p_order,p_amount,'Remboursement confirmé par Stripe',p_refund); end if;
end;$$;
