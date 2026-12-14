create table public.test_refund_requests(
 order_id uuid primary key references public.test_payments(order_id) on delete restrict,
 amount_cents bigint not null check(amount_cents>0),
 reason text not null check(reason in ('retour','annulation','erreur','autre')),
 state text not null default 'prepared' check(state in ('prepared','cancelled')),
 updated_at timestamptz not null default now()
);
alter table public.test_refund_requests enable row level security;
revoke all on public.test_refund_requests from public,anon,authenticated;
grant select,insert,update on public.test_refund_requests to authenticated;
create policy refund_request_read on public.test_refund_requests for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy refund_request_insert on public.test_refund_requests for insert to authenticated with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy refund_request_update on public.test_refund_requests for update to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid()))) with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create function public.check_test_refund_request() returns trigger language plpgsql security invoker set search_path='' as $$
declare p public.test_payments%rowtype;
begin
 select * into p from public.test_payments where order_id=new.order_id;
 if not found or p.payment_status<>'paid' or new.amount_cents>p.amount_cents then raise exception 'Le montant doit être inférieur ou égal au paiement de test confirmé';end if;
 if tg_op='UPDATE' and new.order_id<>old.order_id then raise exception 'Référence non modifiable';end if;
 new.updated_at:=now();
 return new;
end;$$;
revoke all on function public.check_test_refund_request() from public,anon,authenticated;
grant execute on function public.check_test_refund_request() to authenticated;
create trigger validate_test_refund_request before insert or update on public.test_refund_requests for each row execute function public.check_test_refund_request();