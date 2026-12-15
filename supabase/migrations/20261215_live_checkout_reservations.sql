-- Production stock accounting, isolated from stock_lab_* and test_*.
create table public.live_stock_reservations (
 order_id uuid primary key references public.customer_orders(id) on delete restrict,
 items jsonb not null check(jsonb_typeof(items)='array'),
 state text not null default 'reserved' check(state in ('reserved','confirmed','released')),
 expires_at timestamptz not null,
 created_at timestamptz not null default now(),
 changed_at timestamptz not null default now()
);
create index live_stock_reservations_state_idx on public.live_stock_reservations(state,expires_at);
alter table public.live_stock_reservations enable row level security;
revoke all on public.live_stock_reservations from public,anon,authenticated;
grant select,insert,update on public.live_stock_reservations to service_role;

create function public.begin_live_checkout(p_order uuid,p_customer jsonb,p_items jsonb,p_token_hash text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.live_checkout_config%rowtype; seller public.launch_profile_draft%rowtype;
 quote jsonb; line jsonb; qty bigint; taken bigint; available integer;
begin
 select * into cfg from public.live_checkout_config where singleton;
 select * into seller from public.launch_profile_draft where singleton;
 if not found or cfg.sales_enabled is distinct from true or cfg.shipping_cents is null or cfg.import_cents is null
 or nullif(btrim(cfg.legal_version),'') is null or seller.siret is null
 or nullif(btrim(coalesce(seller.details->>'legal_name','')),'') is null
 or nullif(btrim(coalesce(seller.details->>'address','')),'') is null
 or nullif(btrim(coalesce(seller.details->>'vat','')),'') is null then raise exception 'Ventes non autorisées'; end if;
 if p_order is null or p_token_hash !~ '^[0-9a-f]{64}$' or p_customer is null or jsonb_typeof(p_customer)<>'object'
 or length(p_customer::text)>6000 or coalesce(p_customer->>'zip','') !~ '^974[0-9]{2}$'
 or coalesce(p_customer->>'email','') !~ '^[^ @]+@[^ @]+[.][^ @]+$'
 or length(btrim(coalesce(p_customer->>'firstname',''))) not between 1 and 80
 or length(btrim(coalesce(p_customer->>'lastname',''))) not between 1 and 80
 or length(btrim(coalesce(p_customer->>'address',''))) not between 3 and 200
 or length(btrim(coalesce(p_customer->>'city',''))) not between 1 and 100
 or length(btrim(coalesce(p_customer->>'phone',''))) not between 3 and 30 then raise exception 'Coordonnées invalides';end if;
 -- One transaction-level lock serializes availability checks and reservations.
 perform pg_catalog.pg_advisory_xact_lock(97420261215);
 quote:=public.build_customer_order_quote(p_items,cfg.shipping_cents,cfg.import_cents);
 for line in select value from jsonb_array_elements(quote->'items') loop
  select stock into available from public.products where id=line->>'id';
  select coalesce(sum((i->>'qty')::bigint),0) into taken
   from public.live_stock_reservations r cross join lateral jsonb_array_elements(r.items) i
   where i->>'id'=line->>'id' and (r.state='confirmed' or (r.state='reserved' and r.expires_at>now()));
  select sum((v->>'qty')::bigint) into qty from jsonb_array_elements(quote->'items') v where v->>'id'=line->>'id';
  if available-taken<qty then raise exception 'Stock insuffisant';end if;
 end loop;
 insert into public.customer_orders(id,customer,items,subtotal_cents,shipping_cents,import_cost_cents,legal_version,accepted_at)
 values(p_order,p_customer,quote->'items',(quote->>'subtotal_cents')::bigint,cfg.shipping_cents,cfg.import_cents,cfg.legal_version,now());
 insert into public.live_stock_reservations(order_id,items,expires_at)
 values(p_order,quote->'items',now()+interval '30 minutes');
 insert into public.live_order_access(order_id,token_hash) values(p_order,p_token_hash);
 return quote;
end;$$;
revoke all on function public.begin_live_checkout(uuid,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.begin_live_checkout(uuid,jsonb,jsonb,text) to service_role;

create function public.attach_live_session(p_order uuid,p_session text,p_expires timestamptz)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if p_session !~ '^cs_live_[A-Za-z0-9_]+$' or p_expires is null or p_expires<=now() then raise exception 'Session invalide';end if;
 perform pg_catalog.pg_advisory_xact_lock(97420261215);
 update public.customer_orders set stripe_session_id=p_session where id=p_order and stripe_session_id is null and payment_status='pending';
 if not found then raise exception 'Commande indisponible'; end if;
 update public.live_stock_reservations set expires_at=p_expires,changed_at=now() where order_id=p_order and state='reserved';
 if not found then raise exception 'Réservation absente';end if;
end;$$;
revoke all on function public.attach_live_session(uuid,text,timestamptz) from public,anon,authenticated;
grant execute on function public.attach_live_session(uuid,text,timestamptz) to service_role;

create function public.cancel_live_checkout(p_order uuid) returns void
language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(97420261215);
 update public.customer_orders set payment_status='abandoned' where id=p_order and stripe_session_id is null and payment_status='pending';
 if found then update public.live_stock_reservations set state='released',changed_at=now() where order_id=p_order and state='reserved';end if;
end;$$;
revoke all on function public.cancel_live_checkout(uuid) from public,anon,authenticated;
grant execute on function public.cancel_live_checkout(uuid) to service_role;

create function public.transition_live_reservation() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.payment_status is distinct from old.payment_status then
  perform pg_catalog.pg_advisory_xact_lock(97420261215);
  if new.payment_status in ('paid','partially_refunded','refunded') then
   if exists (
    select 1 from public.live_stock_reservations own cross join lateral jsonb_array_elements(own.items) own_item
    join public.products p on p.id=own_item->>'id'
    where own.order_id=new.id and own.state='reserved' and p.stock <
      (select coalesce(sum((i->>'qty')::bigint),0) from public.live_stock_reservations r
       cross join lateral jsonb_array_elements(r.items) i
       where i->>'id'=p.id and (r.state='confirmed' or (r.state='reserved' and r.expires_at>now() and r.order_id<>new.id)))
      + (select sum((j->>'qty')::bigint) from jsonb_array_elements(own.items) j where j->>'id'=p.id)
   ) then raise exception 'Paiement reçu, stock à rapprocher manuellement';end if;
   update public.live_stock_reservations set state='confirmed',changed_at=now() where order_id=new.id and state='reserved';
   if not found and not exists(select 1 from public.live_stock_reservations where order_id=new.id and state='confirmed') then
    raise exception 'Paiement à rapprocher manuellement : réservation libérée ou absente';
   end if;
  elsif new.payment_status in ('expired','failed','abandoned') then
   update public.live_stock_reservations set state='released',changed_at=now() where order_id=new.id and state='reserved';
  end if;
 end if;
 return new;
end;$$;
create trigger live_reservation_payment after update of payment_status on public.customer_orders
for each row execute function public.transition_live_reservation();
revoke all on function public.transition_live_reservation() from public,anon,authenticated;
