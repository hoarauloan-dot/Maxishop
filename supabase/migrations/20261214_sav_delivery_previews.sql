create table public.test_sav_cases(
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.test_orders(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 category text not null check(category in ('annulation','non_recu','non_conforme','retractation','autre')),
 status text not null default 'ouverte' check(status in ('ouverte','en_cours','attente','resolue','fermee')),
 subject text not null check(length(btrim(subject)) between 1 and 120),
 resolution text not null default '' check(length(resolution)<=1000)
);
create index test_sav_cases_order_idx on public.test_sav_cases(order_id);
create table public.test_sav_notes(
 id uuid primary key default gen_random_uuid(),
 case_id uuid not null references public.test_sav_cases(id) on delete restrict,
 created_at timestamptz not null default now(),
 kind text not null check(kind in ('interne','client_simule','reponse_simulee')),
 body text not null check(length(btrim(body)) between 1 and 2000)
);
create index test_sav_notes_case_idx on public.test_sav_notes(case_id,created_at);
create table public.test_delivery_events(
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.test_orders(id) on delete restrict,
 created_at timestamptz not null default now(),
 supplier_status text not null check(supplier_status in ('a_preparer','a_commander','commande','expedie','livre','incident','annule')),
 carrier text not null default '' check(length(carrier)<=120),
 tracking_number text not null default '' check(length(tracking_number)<=120),
 expected_delivery date,
 preview_kind text check(preview_kind in ('expedition','livraison','incident')),
 preview_subject text,
 preview_body text,
 check((preview_kind is null and preview_subject is null and preview_body is null) or (preview_kind is not null and preview_subject is not null and preview_body is not null))
);
create index test_delivery_events_order_idx on public.test_delivery_events(order_id,created_at);
alter table public.test_sav_cases enable row level security;
alter table public.test_sav_notes enable row level security;
alter table public.test_delivery_events enable row level security;
revoke all on public.test_sav_cases,public.test_sav_notes,public.test_delivery_events from public,anon,authenticated;
grant select,insert on public.test_sav_cases,public.test_sav_notes,public.test_delivery_events to authenticated;
grant update(status,resolution) on public.test_sav_cases to authenticated;
create policy sav_cases_read on public.test_sav_cases for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy sav_cases_insert on public.test_sav_cases for insert to authenticated with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy sav_cases_update on public.test_sav_cases for update to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid()))) with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy sav_notes_read on public.test_sav_notes for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy sav_notes_insert on public.test_sav_notes for insert to authenticated with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy delivery_events_read on public.test_delivery_events for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy delivery_events_insert on public.test_delivery_events for insert to authenticated with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
create function public.touch_test_sav_case() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.status in ('resolue','fermee') and length(btrim(new.resolution))=0 then raise exception 'Renseigner la solution avant clôture';end if;
 new.updated_at:=now();
 return new;
end;$$;
revoke all on function public.touch_test_sav_case() from public,anon,authenticated;
grant execute on function public.touch_test_sav_case() to authenticated;
create trigger test_sav_touch before insert or update on public.test_sav_cases for each row execute function public.touch_test_sav_case();
create function public.log_test_delivery() returns trigger language plpgsql security invoker set search_path='' as $$
declare kind text; title text; content text; changed boolean;
begin
 if tg_op='INSERT' then changed:=true;
 else
 if row(old.supplier_status,old.carrier,old.tracking_number,old.expected_delivery) is not distinct from row(new.supplier_status,new.carrier,new.tracking_number,new.expected_delivery) then return new;end if;
 changed:=old.supplier_status is distinct from new.supplier_status;
 end if;
 if changed and exists(select 1 from public.test_payments p where p.order_id=new.order_id and p.payment_status='paid') then
 kind:=case new.supplier_status when 'expedie' then 'expedition' when 'livre' then 'livraison' when 'incident' then 'incident' else null end;
 if kind is not null then
 title:='[SIMULATION] MAXI SHOP — '||case kind when 'expedition' then 'Commande expédiée' when 'livraison' then 'Commande livrée' else 'Incident de livraison' end||' #'||upper(left(new.order_id::text,8));
 content:='Aperçu uniquement — aucun e-mail envoyé.'||chr(10)||'Référence : '||new.order_id::text||chr(10)||case kind when 'expedition' then 'Le fournisseur fictif a déclaré votre commande expédiée.' when 'livraison' then 'La commande de démonstration a été déclarée livrée.' else 'Un incident de livraison fictif est enregistré. Le SAV doit examiner la situation.' end||chr(10)||'Transporteur : '||coalesce(nullif(new.carrier,''),'Non renseigné')||chr(10)||'Suivi fictif : '||coalesce(nullif(new.tracking_number,''),'Non renseigné')||chr(10)||'Date estimée : '||coalesce(new.expected_delivery::text,'Non confirmée')||chr(10)||'Aucun colis réel.';
 end if;
 end if;
 insert into public.test_delivery_events(order_id,supplier_status,carrier,tracking_number,expected_delivery,preview_kind,preview_subject,preview_body)
 values(new.order_id,new.supplier_status,new.carrier,new.tracking_number,new.expected_delivery,kind,title,content);
 return new;
end;$$;
revoke all on function public.log_test_delivery() from public,anon,authenticated;
grant execute on function public.log_test_delivery() to authenticated;
create trigger test_delivery_log after insert or update on public.test_order_operations for each row execute function public.log_test_delivery();
update public.launch_checklist set note='Commande à la demande ; livraison directe gratuite ; délai cible 3 à 4 semaines à confirmer. SAV interne et historique de livraison en simulation. Frais import, coûts, circuit et adresse de retour, transfert de données restent à vérifier.' where item='Livraison, taxes et retours';
