create table public.test_procurement_checks(
 order_id uuid primary key references public.test_orders(id) on delete cascade,
 availability text not null default 'unchecked' check(availability in ('unchecked','available','unavailable')),
 checked_at timestamptz not null default now(),
 note text not null default '' check(length(note)<=1000)
);
alter table public.test_procurement_checks enable row level security;
revoke all on public.test_procurement_checks from public,anon,authenticated;
grant select,insert,update on public.test_procurement_checks to authenticated;
create policy test_procurement_read on public.test_procurement_checks for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy test_procurement_insert on public.test_procurement_checks for insert to authenticated with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy test_procurement_update on public.test_procurement_checks for update to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid()))) with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create function public.check_test_procurement() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' and new.order_id<>old.order_id then raise exception 'Référence non modifiable';end if;
 if not exists(select 1 from public.test_payments p where p.order_id=new.order_id and p.payment_status='paid') then raise exception 'Paiement de test confirmé requis';end if;
 if new.availability<>'unchecked' and length(btrim(new.note))=0 then raise exception 'Renseigner le résultat fictif de la vérification';end if;
 new.checked_at:=now();
 return new;
end;$$;
revoke all on function public.check_test_procurement() from public,anon,authenticated;
grant execute on function public.check_test_procurement() to authenticated;
create trigger test_procurement_validate before insert or update on public.test_procurement_checks for each row execute function public.check_test_procurement();
