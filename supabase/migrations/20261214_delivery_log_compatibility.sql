alter table public.test_delivery_events drop constraint test_delivery_events_order_id_fkey;
alter table public.test_delivery_events add constraint test_delivery_events_order_id_fkey foreign key(order_id) references public.test_orders(id) on delete cascade;
grant select,insert on public.test_delivery_events to service_role;
grant execute on function public.log_test_delivery() to service_role;
