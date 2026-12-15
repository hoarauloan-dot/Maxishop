begin;
do $$ begin
 if (select sales_enabled from public.live_checkout_config) or exists(select 1 from public.test_payments where payment_status='pending') or exists(select 1 from public.test_email_jobs where state in ('queued','claimed')) then raise exception 'Unexpected active sales or test work';end if;
end $$;
update public.test_notification_settings set auto_queue=false where singleton;
do $$ declare t text; cols text; begin
for t in select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' and (table_name like 'test\_%' escape '\' or table_name like 'stock\_lab\_%' escape '\') loop
 select string_agg(quote_ident(column_name),',') into cols from information_schema.columns where table_schema='public' and table_name=t;
 execute format('revoke all privileges on table public.%I from public,anon,authenticated',t);
 execute format('revoke all privileges (%s) on table public.%I from public,anon,authenticated',cols,t);
end loop;
end $$;
revoke execute on function public.create_test_order(uuid,jsonb),public.create_test_customer_order(uuid,jsonb),public.stock_lab_available(),public.stock_lab_reserve(uuid,jsonb),public.stock_lab_transition(uuid,text) from public,anon,authenticated;
revoke execute on function public.claim_test_email_job(uuid),public.ack_test_email_job(uuid,uuid,text) from service_role;
create table public.customer_order_operations (
 order_id uuid primary key references public.customer_orders(id) on delete restrict,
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
 internal_note text not null default '' check(length(internal_note)<=1000),
 updated_at timestamptz not null default now()
);
create table public.customer_sav_cases(
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.customer_orders(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 category text not null check(category in ('annulation','non_recu','non_conforme','retractation','autre')),
 status text not null default 'ouverte' check(status in ('ouverte','en_cours','attente','resolue','fermee')),
 subject text not null check(length(btrim(subject)) between 1 and 120),
 resolution text not null default '' check(length(resolution)<=1000),
 check(status not in ('resolue','fermee') or length(btrim(resolution))>0)
);
create index customer_sav_cases_order_idx on public.customer_sav_cases(order_id);
create table public.customer_sav_notes(
 id uuid primary key default gen_random_uuid(),
 case_id uuid not null references public.customer_sav_cases(id) on delete restrict,
 created_at timestamptz not null default now(),
 kind text not null check(kind in ('interne','client','reponse')),
 body text not null check(length(btrim(body)) between 1 and 2000)
);
create index customer_sav_notes_case_idx on public.customer_sav_notes(case_id);
alter table public.customer_order_operations enable row level security;
alter table public.customer_sav_cases enable row level security;
alter table public.customer_sav_notes enable row level security;
revoke all on public.customer_order_operations,public.customer_sav_cases,public.customer_sav_notes from public,anon,authenticated,service_role;
grant select,insert,update on public.customer_order_operations to authenticated,service_role;
grant select,insert(order_id,category,subject),update(status,resolution) on public.customer_sav_cases to authenticated;
grant select,insert(case_id,kind,body) on public.customer_sav_notes to authenticated;
grant select,insert,update on public.customer_sav_cases to service_role;
grant select,insert on public.customer_sav_notes to service_role;
create policy live_ops_read on public.customer_order_operations for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy live_ops_insert on public.customer_order_operations for insert to authenticated with check(exists(select 1 from public.admins where user_id=(select auth.uid())) and exists(select 1 from public.customer_orders o where o.id=order_id and o.payment_status in ('paid','partially_refunded','refunded')));
create policy live_ops_update on public.customer_order_operations for update to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid()))) with check(exists(select 1 from public.admins where user_id=(select auth.uid())) and exists(select 1 from public.customer_orders o where o.id=order_id and o.payment_status in ('paid','partially_refunded','refunded')));
create policy live_sav_read on public.customer_sav_cases for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy live_sav_insert on public.customer_sav_cases for insert to authenticated with check(exists(select 1 from public.admins where user_id=(select auth.uid())) and exists(select 1 from public.customer_orders o where o.id=order_id and o.payment_status in ('paid','partially_refunded','refunded')));
create policy live_sav_update on public.customer_sav_cases for update to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid()))) with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy live_sav_notes_read on public.customer_sav_notes for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy live_sav_notes_insert on public.customer_sav_notes for insert to authenticated with check(exists(select 1 from public.admins where user_id=(select auth.uid())) and exists(select 1 from public.customer_sav_cases c where c.id=case_id));
create function public.touch_live_ops() returns trigger language plpgsql security invoker set search_path='' as $$ begin
 if tg_op='UPDATE' and new.order_id<>old.order_id then raise exception 'Order immutable';end if;
 new.updated_at:=now();return new;
end $$;
create trigger live_ops_touch before insert or update on public.customer_order_operations for each row execute function public.touch_live_ops();
create function public.touch_live_sav() returns trigger language plpgsql security invoker set search_path='' as $$ begin new.updated_at:=now();return new;end $$;
create trigger live_sav_touch before update on public.customer_sav_cases for each row execute function public.touch_live_sav();
revoke execute on function public.touch_live_ops(),public.touch_live_sav() from public,anon,authenticated;
grant update(fulfillment_status,tracking,note) on public.customer_orders to authenticated;
create policy live_order_tracking_update on public.customer_orders for update to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())) and payment_status in ('paid','partially_refunded','refunded')) with check(exists(select 1 from public.admins where user_id=(select auth.uid())) and payment_status in ('paid','partially_refunded','refunded'));
commit;