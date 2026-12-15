begin;
create table public.launch_profile_draft(
 singleton boolean primary key default true check(singleton),
 siren text check(siren is null or siren ~ '^[0-9]{9}$'),
 siret text check(siret is null or siret ~ '^[0-9]{14}$'),
 details jsonb not null default '{}'::jsonb check(jsonb_typeof(details)='object' and octet_length(details::text)<=20000 and details - array['legal_name','address','email','phone','start_date','registration','vat','domain','mediator','return_address','return_cost','customs','delivery','privacy','rep','host'] = '{}'::jsonb),
 check(siren is null or siret is null or left(siret,9)=siren)
);
insert into public.launch_profile_draft(singleton,details) values(true,'{"email":"maxishop.re@gmail.com","start_date":"2027-01-01"}'::jsonb);
alter table public.launch_profile_draft enable row level security;
revoke all on public.launch_profile_draft from public,anon,authenticated,service_role;
grant select,update(siren,siret,details) on public.launch_profile_draft to authenticated;
grant select on public.launch_profile_draft to service_role;
create policy launch_profile_admin_read on public.launch_profile_draft for select to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy launch_profile_admin_update on public.launch_profile_draft for update to authenticated using(exists(select 1 from public.admins where user_id=(select auth.uid()))) with check(exists(select 1 from public.admins where user_id=(select auth.uid())));
commit;