begin;
create table public.test_email_jobs (
 id uuid primary key default gen_random_uuid(),
 order_id uuid not null references public.test_payments(order_id) on delete restrict,
 kind text not null check (kind in ('confirmation','expedition','livraison','incident')),
 state text not null default 'queued' check (state in ('queued','claimed','sent','uncertain')),
 created_at timestamptz not null default now(),
 claim_token uuid unique,
 claimed_at timestamptz,
 finished_at timestamptz,
 unique(order_id,kind),
 check ((state='queued' and claim_token is null and claimed_at is null and finished_at is null) or
 (state='claimed' and claim_token is not null and claimed_at is not null and finished_at is null) or
 (state in ('sent','uncertain') and claim_token is not null and claimed_at is not null and finished_at is not null))
);
alter table public.test_email_jobs enable row level security;
revoke all on table public.test_email_jobs from public,anon,authenticated;
grant select(id,order_id,kind,state,created_at,claimed_at,finished_at),insert(order_id,kind) on public.test_email_jobs to authenticated;
grant select,insert,update on public.test_email_jobs to service_role;
create policy test_email_admin_read on public.test_email_jobs for select to authenticated using (exists(select 1 from public.admins where user_id=(select auth.uid())));
create policy test_email_admin_queue on public.test_email_jobs for insert to authenticated with check (
 state='queued' and claim_token is null and claimed_at is null and finished_at is null and
 exists(select 1 from public.admins where user_id=(select auth.uid())) and
 exists(select 1 from public.test_payments p where p.order_id=test_email_jobs.order_id and p.payment_status='paid') and
 ((kind='confirmation' and exists(select 1 from public.test_mailbox m where m.order_id=test_email_jobs.order_id)) or
 (kind<>'confirmation' and exists(select 1 from public.test_delivery_events d where d.order_id=test_email_jobs.order_id and d.preview_kind=test_email_jobs.kind)))
);
create function public.claim_test_email_job(p_claim uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j public.test_email_jobs%rowtype;
begin
 if p_claim is null then raise exception 'Missing claim'; end if;
 perform pg_catalog.pg_advisory_xact_lock(974421);
 update public.test_email_jobs set state='uncertain',finished_at=now() where state='claimed' and claimed_at<now()-interval '10 minutes';
 if exists(select 1 from public.test_email_jobs where claim_token=p_claim) or exists(select 1 from public.test_email_jobs where state='claimed') then return null; end if;
 if (select count(*) from public.test_email_jobs where claimed_at>=date_trunc('day',now(),'UTC'))>=10 then return null; end if;
 select * into j from public.test_email_jobs where state='queued' order by created_at,id limit 1 for update;
 if not found then return null; end if;
 update public.test_email_jobs set state='claimed',claim_token=p_claim,claimed_at=now() where id=j.id;
 return jsonb_build_object('id',j.id,'order_id',j.order_id,'kind',j.kind,'claim_token',p_claim);
end $$;
create function public.ack_test_email_job(p_job uuid,p_claim uuid,p_result text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare j public.test_email_jobs%rowtype;
begin
 if p_job is null or p_claim is null or p_result is null or p_result not in ('sent','uncertain') then return false; end if;
 select * into j from public.test_email_jobs where id=p_job and claim_token=p_claim for update;
 if not found then return false; end if;
 if j.state=p_result then return true; end if;
 if j.state='sent' or j.state='queued' then return false; end if;
 update public.test_email_jobs set state=p_result,finished_at=now() where id=j.id;
 return true;
end $$;
revoke execute on function public.claim_test_email_job(uuid),public.ack_test_email_job(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.claim_test_email_job(uuid),public.ack_test_email_job(uuid,uuid,text) to service_role;
commit;