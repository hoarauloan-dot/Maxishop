create table public.procurement_config(
 singleton boolean primary key default true check(singleton),
 strategy text not null check(strategy in ('on_demand','hybrid')),
 default_product_mode text not null check(default_product_mode in ('on_demand','in_stock','unavailable')),
 delivery_route text check(delivery_route in ('via_seller','direct_supplier')),
 updated_at timestamptz not null default now()
);
insert into public.procurement_config(singleton,strategy,default_product_mode) values(true,'on_demand','on_demand');
alter table public.procurement_config enable row level security;
revoke all on public.procurement_config from public,anon,authenticated;
grant select on public.procurement_config to authenticated;
grant select,insert,update on public.procurement_config to service_role;
create policy procurement_config_admin_read on public.procurement_config for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create table public.product_procurement_overrides(
 product_id text primary key references public.products(id) on delete cascade,
 mode text not null check(mode in ('on_demand','in_stock','unavailable')),
 updated_at timestamptz not null default now()
);
alter table public.product_procurement_overrides enable row level security;
revoke all on public.product_procurement_overrides from public,anon,authenticated;
grant select on public.product_procurement_overrides to authenticated;
grant select,insert,update,delete on public.product_procurement_overrides to service_role;
create policy procurement_override_admin_read on public.product_procurement_overrides for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
update public.launch_checklist set note='Mode choisi : sur commande au lancement, hybride ensuite. Quantités du catalogue non assimilées à un stock physique. Disponibilité fournisseur, provenance, acheminement, délai, parcours client réel et stock par variante à valider.' where item='Stock et commande réelle';
