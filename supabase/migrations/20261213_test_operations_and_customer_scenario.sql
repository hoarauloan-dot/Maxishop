create table public.test_order_operations(
 order_id uuid primary key references public.test_orders(id) on delete cascade,
 updated_at timestamptz not null default now(),
 supplier_name text not null default '' check(length(supplier_name)<=120),
 supplier_reference text not null default '' check(length(supplier_reference)<=120),
 supplier_status text not null default 'a_preparer' check(supplier_status in ('a_preparer','a_commander','commande','expedie','livre','incident','annule')),
 carrier text not null default '' check(length(carrier)<=120),
 tracking_number text not null default '' check(length(tracking_number)<=120),
 expected_delivery date,
 purchase_cents bigint check(purchase_cents between 0 and 99999999),
 shipping_cents bigint check(shipping_cents between 0 and 99999999),
 import_cents bigint check(import_cents between 0 and 99999999),
 fees_cents bigint check(fees_cents between 0 and 99999999),
 other_cents bigint check(other_cents between 0 and 99999999),
 internal_note text not null default '' check(length(internal_note)<=1000)
);
alter table public.test_order_operations enable row level security;
revoke all on public.test_order_operations from public,anon,authenticated;
grant select,insert,update on public.test_order_operations to authenticated;
create policy ops_admin_select on public.test_order_operations for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy ops_admin_insert on public.test_order_operations for insert to authenticated with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy ops_admin_update on public.test_order_operations for update to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid()))) with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create table public.test_order_profiles(
 order_id uuid primary key references public.test_orders(id) on delete cascade,
 created_at timestamptz not null default now(),
 scenario text not null default 'standard' check(scenario='standard'),
 accepted_at timestamptz not null default now(),
 legal_version text not null default 'simulation-v1' check(legal_version='simulation-v1')
);
alter table public.test_order_profiles enable row level security;
revoke all on public.test_order_profiles from public,anon,authenticated;
grant select,insert on public.test_order_profiles to authenticated;
create policy profiles_admin_select on public.test_order_profiles for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy profiles_admin_insert on public.test_order_profiles for insert to authenticated with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create function public.create_test_customer_order(p_id uuid,p_items jsonb) returns uuid language plpgsql security invoker set search_path='' as $$
declare ref uuid; purchase bigint; missing bigint;
begin
 if not exists(select 1 from public.admins where user_id=(select auth.uid())) then raise exception 'Accès interdit';end if;
 ref:=public.create_test_order(p_id,p_items);
 insert into public.test_order_profiles(order_id) values(ref) on conflict(order_id) do nothing;
 select sum(round(c.cost*100)::bigint*(x->>'qty')::integer),count(*) filter(where c.cost is null)
 into purchase,missing from public.test_orders o cross join lateral jsonb_array_elements(o.items) x left join public.product_costs c on c.product_id=x->>'id' where o.id=ref;
 insert into public.test_order_operations(order_id,purchase_cents) values(ref,case when missing=0 then purchase else null end) on conflict(order_id) do nothing;
 return ref;
end;$$;
revoke all on function public.create_test_customer_order(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.create_test_customer_order(uuid,jsonb) to authenticated;