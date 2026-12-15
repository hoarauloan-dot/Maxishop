-- Queue each customer-facing milestone once, only for a confirmed payment.
create function public.queue_live_fulfillment_notification() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.payment_status in ('paid','partially_refunded') and new.fulfillment_status is distinct from old.fulfillment_status then
  if new.fulfillment_status='expediee' and btrim(new.tracking)<>'' then
   insert into public.live_notification_jobs(order_id,kind) values(new.id,'shipping') on conflict do nothing;
  elsif new.fulfillment_status='livree' then
   insert into public.live_notification_jobs(order_id,kind) values(new.id,'delivery') on conflict do nothing;
  end if;
 end if;
 return new;
end; $$;
create trigger queue_live_fulfillment after update of fulfillment_status,tracking on public.customer_orders
for each row execute function public.queue_live_fulfillment_notification();
revoke all on function public.queue_live_fulfillment_notification() from public,anon,authenticated;
