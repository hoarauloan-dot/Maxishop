-- Permit a pending INPI filing reference instead of an assigned SIRET.
-- Seller identity, address, VAT status, final CGV and the sales lock still apply.
create or replace function public.begin_live_checkout(p_order uuid,p_customer jsonb,p_items jsonb,p_token_hash text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.live_checkout_config%rowtype; seller public.launch_profile_draft%rowtype;
 quote jsonb; line jsonb; qty bigint; taken bigint; available integer;
begin
 select * into cfg from public.live_checkout_config where singleton;
 select * into seller from public.launch_profile_draft where singleton;
 if not found or cfg.sales_enabled is distinct from true or cfg.shipping_cents is null or cfg.import_cents is null
 or nullif(btrim(cfg.legal_version),'') is null
 or (seller.siret is null and coalesce(seller.details->>'registration','') !~ '^J[0-9]{11}$')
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

create or replace function public.issue_live_invoice(p_order uuid) returns bigint
language plpgsql security invoker set search_path='' as $$
declare o public.customer_orders%rowtype; seller jsonb; n bigint;
begin
 select * into o from public.customer_orders where id=p_order for update;
 if not found or o.payment_status not in ('paid','partially_refunded','refunded') or o.stripe_session_id is null then raise exception 'Paiement confirmé nécessaire'; end if;
 select number into n from public.live_invoices where order_id=p_order;
 if found then return n; end if;
 select jsonb_build_object('siren',siren,'siret',siret,'registration_note',case when siret is null then 'SIRET en cours d''attribution' else null end,'details',details) into seller from public.launch_profile_draft where singleton;
 if (seller->>'siret' is null and coalesce(seller->'details'->>'registration','') !~ '^J[0-9]{11}$') or length(btrim(coalesce(seller->'details'->>'legal_name',''))) = 0
 or length(btrim(coalesce(seller->'details'->>'address',''))) = 0
 or length(btrim(coalesce(seller->'details'->>'email',''))) = 0
 or length(btrim(coalesce(seller->'details'->>'vat',''))) = 0 then
  raise exception 'Identité et régime fiscal du vendeur à valider avant facture';
 end if;
 update public.live_document_counter set last_number=last_number+1 where kind='invoice' returning last_number into n;
 insert into public.live_invoices(order_id,number,issued_at,seller,customer,items,subtotal_cents,shipping_cents,import_cost_cents,total_cents,currency,legal_version,payment_reference)
 values(o.id,n,now(),seller,o.customer,o.items,o.subtotal_cents,o.shipping_cents,o.import_cost_cents,o.total_cents,o.currency,o.legal_version,o.stripe_session_id);
 return n;
end; $$;
