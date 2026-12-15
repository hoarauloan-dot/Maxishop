begin;
create table public.test_invoice_documents (
 order_id uuid primary key references public.test_payments(order_id) on delete restrict,
 number bigint not null unique check(number>0),
 issued_at timestamptz not null default now(),
 ordered_at timestamptz not null,
 items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items)>0),
 total_cents bigint not null check(total_cents>0)
);
create table public.test_withdrawal_requests (
 order_id uuid primary key references public.test_payments(order_id) on delete restrict,
 case_id uuid not null unique references public.test_sav_cases(id) on delete restrict,
 received_at timestamptz not null default now()
);
create table public.test_notification_settings (
 singleton boolean primary key default true check(singleton),
 auto_queue boolean not null default false
);
insert into public.test_notification_settings(singleton,auto_queue) values(true,false);
alter table public.test_invoice_documents enable row level security;
alter table public.test_withdrawal_requests enable row level security;
alter table public.test_notification_settings enable row level security;
revoke all on public.test_invoice_documents,public.test_withdrawal_requests,public.test_notification_settings from public,anon,authenticated,service_role;
grant select,insert(order_id) on public.test_invoice_documents,public.test_withdrawal_requests to authenticated;
grant select,insert on public.test_invoice_documents,public.test_withdrawal_requests to service_role;
grant select,update(auto_queue) on public.test_notification_settings to authenticated;
grant select on public.test_notification_settings to service_role;
create policy invoice_test_read on public.test_invoice_documents for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy invoice_test_insert on public.test_invoice_documents for insert to authenticated with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy withdrawal_test_read on public.test_withdrawal_requests for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy withdrawal_test_insert on public.test_withdrawal_requests for insert to authenticated with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy notification_test_read on public.test_notification_settings for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy notification_test_update on public.test_notification_settings for update to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid()))) with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create function public.build_test_invoice_document() returns trigger language plpgsql security invoker set search_path='' as $$
declare o public.test_orders%rowtype; p public.test_payments%rowtype;
begin
 if current_user='authenticated' and not exists(select 1 from public.admins where user_id=(select auth.uid())) then raise exception 'Admin required' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(974422);
 select * into o from public.test_orders where id=new.order_id;
 select * into p from public.test_payments where order_id=new.order_id and payment_status='paid';
 if o.id is null or p.order_id is null or p.amount_cents<>o.subtotal_cents then raise exception 'Verified test payment required';end if;
 select coalesce(max(number),0)+1 into new.number from public.test_invoice_documents;
 new.issued_at:=now();new.ordered_at:=o.created_at;new.items:=o.items;new.total_cents:=p.amount_cents;
 return new;
end $$;
create trigger build_test_invoice before insert on public.test_invoice_documents for each row execute function public.build_test_invoice_document();
create function public.build_test_withdrawal_request() returns trigger language plpgsql security invoker set search_path='' as $$
declare c uuid;
begin
 if current_user='authenticated' and not exists(select 1 from public.admins where user_id=(select auth.uid())) then raise exception 'Admin required' using errcode='42501';end if;
 perform pg_catalog.pg_advisory_xact_lock(974423);
 if exists(select 1 from public.test_withdrawal_requests where order_id=new.order_id) then raise exception 'Already recorded' using errcode='23505';end if;
 if not exists(select 1 from public.test_payments where order_id=new.order_id and payment_status='paid') or not exists(select 1 from public.test_order_profiles where order_id=new.order_id) then raise exception 'Paid fictional customer order required';end if;
 insert into public.test_sav_cases(order_id,category,subject) values(new.order_id,'retractation','Rétractation fictive — simulation client') returning id into c;
 new.case_id:=c;new.received_at:=now();
 return new;
end $$;
create trigger build_test_withdrawal before insert on public.test_withdrawal_requests for each row execute function public.build_test_withdrawal_request();
create function public.auto_queue_test_notification() returns trigger language plpgsql security invoker set search_path='' as $$
declare k text;
begin
 if not coalesce((select auto_queue from public.test_notification_settings where singleton),false) then return new;end if;
 if tg_table_name='test_mailbox' then k:='confirmation';else k:=new.preview_kind;end if;
 if k is null or k not in ('confirmation','expedition','livraison','incident') then return new;end if;
 if exists(select 1 from public.test_payments where order_id=new.order_id and payment_status='paid') then
 insert into public.test_email_jobs(order_id,kind) values(new.order_id,k) on conflict(order_id,kind) do nothing;
 end if;
 return new;
end $$;
create trigger auto_queue_test_confirmation after insert on public.test_mailbox for each row execute function public.auto_queue_test_notification();
create trigger auto_queue_test_delivery after insert on public.test_delivery_events for each row execute function public.auto_queue_test_notification();
revoke execute on function public.build_test_invoice_document(),public.build_test_withdrawal_request(),public.auto_queue_test_notification() from public,anon,authenticated;
commit;