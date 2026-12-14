create table public.stock_lab_items(
 sku text primary key,
 label text not null,
 initial_qty integer not null check(initial_qty between 0 and 1000),
 unit_cents integer not null check(unit_cents>0)
);
insert into public.stock_lab_items values ('demo-tshirt-m','T-shirt fictif — M',3,2000),('demo-tshirt-l','T-shirt fictif — L',2,2000),('demo-sac','Sac fictif — taille unique',4,3000);
create table public.stock_lab_orders(
 id uuid primary key,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 state text not null default 'reserved' check(state in ('reserved','confirmed','cancelled','expired')),
 items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 20),
 subtotal_cents bigint not null check(subtotal_cents>0),
 changed_at timestamptz not null default now()
);
create index stock_lab_orders_state_idx on public.stock_lab_orders(state,expires_at);
alter table public.stock_lab_items enable row level security;
alter table public.stock_lab_orders enable row level security;
revoke all on public.stock_lab_items,public.stock_lab_orders from public,anon,authenticated;
grant select on public.stock_lab_items,public.stock_lab_orders to authenticated;
grant insert,update(state,changed_at) on public.stock_lab_orders to authenticated;
create policy lab_items_admin_read on public.stock_lab_items for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy lab_orders_admin_read on public.stock_lab_orders for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy lab_orders_admin_insert on public.stock_lab_orders for insert to authenticated with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy lab_orders_admin_update on public.stock_lab_orders for update to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid()))) with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create function public.stock_lab_available() returns table(sku text,label text,initial_qty integer,reserved_qty bigint,confirmed_qty bigint,available_qty bigint) language sql stable security invoker set search_path='' as $$
 select s.sku,s.label,s.initial_qty,
 coalesce(sum((i->>'qty')::bigint) filter(where o.state='reserved' and o.expires_at>now()),0)::bigint,
 coalesce(sum((i->>'qty')::bigint) filter(where o.state='confirmed'),0)::bigint,
 s.initial_qty-coalesce(sum((i->>'qty')::bigint) filter(where o.state='confirmed' or (o.state='reserved' and o.expires_at>now())),0)::bigint
 from public.stock_lab_items s left join (public.stock_lab_orders o cross join lateral jsonb_array_elements(o.items) i) on i->>'sku'=s.sku
 where exists(select 1 from public.admins where user_id=(select auth.uid()))
 group by s.sku,s.label,s.initial_qty order by s.sku;
$$;
create function public.stock_lab_reserve(p_id uuid,p_items jsonb) returns uuid language plpgsql security invoker set search_path='' as $$
declare item jsonb; s public.stock_lab_items%rowtype; q integer; avail bigint; total bigint:=0; snapshot jsonb:='[]'; old public.stock_lab_orders%rowtype;
begin
 if not exists(select 1 from public.admins where user_id=(select auth.uid())) then raise exception 'Accès interdit';end if;
 if p_id is null or p_items is null or jsonb_typeof(p_items)<>'array' then raise exception 'Panier invalide';end if;
 if jsonb_array_length(p_items) not between 1 and 20 then raise exception 'Panier invalide';end if;
 for item in select value from jsonb_array_elements(p_items) loop
 if jsonb_typeof(item)<>'object' or coalesce(item->>'qty','') !~ '^[1-9][0-9]{0,2}$' or length(coalesce(item->>'sku','')) not between 1 and 80 then raise exception 'Article ou quantité invalide';end if;
 end loop;
 perform pg_advisory_xact_lock(97420261214);
 update public.stock_lab_orders set state='expired',changed_at=now() where state='reserved' and expires_at<=now();
 select * into old from public.stock_lab_orders where id=p_id;
 for item in select jsonb_build_object('sku',v->>'sku','qty',sum((v->>'qty')::integer)) from jsonb_array_elements(p_items) v group by v->>'sku' order by v->>'sku' loop
 q:=(item->>'qty')::integer;
 select * into s from public.stock_lab_items where sku=item->>'sku';if not found then raise exception 'Article fictif inconnu';end if;
 if old.id is null then
 select x.available_qty into avail from public.stock_lab_available() x where x.sku=s.sku;
 if q>avail then raise exception 'Stock fictif insuffisant : % (disponible : %)',s.label,avail;end if;
 end if;
 snapshot:=snapshot||jsonb_build_array(jsonb_build_object('sku',s.sku,'label',s.label,'qty',q,'unit_cents',s.unit_cents));
 total:=total+q::bigint*s.unit_cents;
 end loop;
 if old.id is not null then if old.items<>snapshot then raise exception 'Référence déjà utilisée pour un autre panier';end if;return p_id;end if;
 insert into public.stock_lab_orders(id,expires_at,items,subtotal_cents) values(p_id,now()+interval '15 minutes',snapshot,total);
 return p_id;
end;$$;
create function public.stock_lab_transition(p_id uuid,p_action text) returns text language plpgsql security invoker set search_path='' as $$
declare o public.stock_lab_orders%rowtype; next_state text;
begin
 if not exists(select 1 from public.admins where user_id=(select auth.uid())) then raise exception 'Accès interdit';end if;
 if p_action not in ('confirm','cancel','expire') or p_action is null then raise exception 'Action invalide';end if;
 perform pg_advisory_xact_lock(97420261214);
 update public.stock_lab_orders set state='expired',changed_at=now() where state='reserved' and expires_at<=now();
 select * into o from public.stock_lab_orders where id=p_id;
 if not found then raise exception 'Commande fictive inconnue';end if;
 if p_action='confirm' and o.state in ('reserved','confirmed') then next_state:='confirmed';
 elsif p_action='cancel' and o.state in ('reserved','cancelled') then next_state:='cancelled';
 elsif p_action='expire' and o.state in ('reserved','expired') then next_state:='expired';
 else raise exception 'Transition interdite : %',o.state;end if;
 if o.state<>next_state then update public.stock_lab_orders set state=next_state,changed_at=now() where id=p_id;end if;
 return next_state;
end;$$;
revoke all on function public.stock_lab_available(),public.stock_lab_reserve(uuid,jsonb),public.stock_lab_transition(uuid,text) from public,anon,authenticated;
grant execute on function public.stock_lab_available(),public.stock_lab_reserve(uuid,jsonb),public.stock_lab_transition(uuid,text) to authenticated;
