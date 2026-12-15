-- A tracking number may be entered after the order is marked shipped.
-- Queue its notification once the number exists, even when the status is unchanged.
create or replace function public.queue_live_fulfillment_notification() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.payment_status in ('paid','partially_refunded') then
  if new.fulfillment_status='expediee' and nullif(btrim(coalesce(new.tracking,'')),'') is not null
   and (new.fulfillment_status is distinct from old.fulfillment_status
    or new.tracking is distinct from old.tracking) then
   insert into public.live_notification_jobs(order_id,kind) values(new.id,'shipping') on conflict do nothing;
  elsif new.fulfillment_status='livree' and new.fulfillment_status is distinct from old.fulfillment_status then
   insert into public.live_notification_jobs(order_id,kind) values(new.id,'delivery') on conflict do nothing;
  end if;
 end if;
 return new;
end; $$;
