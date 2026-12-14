create table public.live_checkout_config(
 singleton boolean primary key default true check(singleton),
 sales_enabled boolean not null default false check(sales_enabled=false),
 shipping_cents bigint check(shipping_cents>=0),
 import_cents bigint check(import_cents>=0),
 legal_version text,
 updated_at timestamptz not null default now()
);
insert into public.live_checkout_config(singleton) values(true);
alter table public.live_checkout_config enable row level security;
revoke all on public.live_checkout_config from public,anon,authenticated;
grant select on public.live_checkout_config to authenticated,service_role;
create policy live_config_admin_read on public.live_checkout_config for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create function public.guard_real_order_insert() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.live_checkout_config where singleton and sales_enabled and shipping_cents is not null and import_cents is not null and legal_version is not null) then raise exception 'Ventes réelles verrouillées';end if;
 return new;
end;$$;
revoke all on function public.guard_real_order_insert() from public,anon,authenticated;
grant execute on function public.guard_real_order_insert() to service_role;
create trigger guard_real_order_before_insert before insert on public.customer_orders for each row execute function public.guard_real_order_insert();
create function public.build_customer_order_quote(p_items jsonb,p_shipping_cents bigint,p_import_cents bigint) returns jsonb language plpgsql security invoker set search_path='' as $$
declare item jsonb; p public.products%rowtype; q integer; sz text; count_for_id bigint; result_items jsonb:='[]'; total bigint:=0; unit_cents bigint; range_match text[];
begin
 if p_items is null or jsonb_typeof(p_items)<>'array' or p_shipping_cents is null or p_import_cents is null or p_shipping_cents not between 0 and 99999999 or p_import_cents not between 0 and 99999999 then raise exception 'Devis invalide';end if;
 if jsonb_array_length(p_items) not between 1 and 100 then raise exception 'Panier invalide';end if;
 for item in select value from jsonb_array_elements(p_items) loop
 if jsonb_typeof(item)<>'object' or coalesce(item->>'qty','') !~ '^[1-9][0-9]{0,2}$' or length(coalesce(item->>'id','')) not between 1 and 120 then raise exception 'Article ou quantité invalide';end if;
 end loop;
 for item in select value from jsonb_array_elements(p_items) loop
 q:=(item->>'qty')::integer;sz:=coalesce(item->>'size','');
 select * into p from public.products where id=item->>'id' and published and price>0 and stock>0;
 if not found then raise exception 'Article indisponible';end if;
 select sum((v->>'qty')::integer) into count_for_id from jsonb_array_elements(p_items) v where v->>'id'=p.id;
 if count_for_id>p.stock then raise exception 'Quantité indisponible';end if;
 if btrim(p.sizes)='' then
 if sz<>'' then raise exception 'Taille invalide';end if;
 else
 range_match:=regexp_match(btrim(p.sizes),'^([0-9]+)[[:space:]]*(à|-|–)[[:space:]]*([0-9]+)$','i');
 if range_match is not null then
 if sz !~ '^[0-9]{1,3}$' or sz::integer not between range_match[1]::integer and range_match[3]::integer then raise exception 'Pointure invalide';end if;
 elsif not exists(select 1 from regexp_split_to_table(p.sizes,'[/,;\\n]') s where btrim(s)=sz and sz<>'') then raise exception 'Taille invalide';end if;
 end if;
 unit_cents:=round(p.price*100)::bigint;total:=total+unit_cents*q;
 result_items:=result_items||jsonb_build_array(jsonb_build_object('id',p.id,'name',p.name,'size',sz,'qty',q,'unit_cents',unit_cents));
 end loop;
 if total+p_shipping_cents+p_import_cents>99999999 then raise exception 'Total hors limite';end if;
 return jsonb_build_object('items',result_items,'subtotal_cents',total,'shipping_cents',p_shipping_cents,'import_cost_cents',p_import_cents,'total_cents',total+p_shipping_cents+p_import_cents,'currency','eur');
end;$$;
revoke all on function public.build_customer_order_quote(jsonb,bigint,bigint) from public,anon,authenticated;
grant execute on function public.build_customer_order_quote(jsonb,bigint,bigint) to service_role;