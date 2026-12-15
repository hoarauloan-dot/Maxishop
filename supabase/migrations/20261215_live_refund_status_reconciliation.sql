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
end;$$;
