-- Record advertising page displays alongside the existing site-wide total.
alter table public.site_daily_events
  drop constraint if exists site_daily_events_name_valid;

alter table public.site_daily_events
  add constraint site_daily_events_name_valid check (
    event_name in (
      'page_view', 'advertising_page_view', 'home_view', 'crowd_forecast_view', 'plan_created',
      'plan_image_saved', 'plan_shared', 'unique_visitor', 'home_page_view', 'crowd_forecast_page_view'
    )
  );

create or replace function public.increment_site_analytics_event(site_event_name text)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  target_date date;
begin
  if site_event_name is null or site_event_name not in (
    'page_view', 'advertising_page_view', 'home_view', 'crowd_forecast_view', 'plan_created',
    'plan_image_saved', 'plan_shared', 'home_page_view', 'crowd_forecast_page_view'
  ) then
    return false;
  end if;

  target_date := timezone('Asia/Tokyo', now())::date;

  insert into public.site_daily_events (event_name, event_date, event_count, updated_at)
  select event_name, target_date, 1, now()
  from unnest(case when site_event_name = 'advertising_page_view'
    then array['advertising_page_view', 'page_view']
    else array[site_event_name]
  end) as events(event_name)
  on conflict (event_name, event_date)
  do update set
    event_count = public.site_daily_events.event_count + 1,
    updated_at = now();

  return true;
end;
$$;

revoke all on function public.increment_site_analytics_event(text)
  from public, anon, authenticated;
grant execute on function public.increment_site_analytics_event(text) to service_role;
