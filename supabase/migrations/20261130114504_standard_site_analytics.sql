-- Preserve the old counters; standard page counts and period UU start separately.
create table public.site_analytics_settings (
  id text primary key check (id = 'standard'),
  started_at timestamptz not null default now()
);
insert into public.site_analytics_settings(id) values ('standard');
alter table public.site_analytics_settings enable row level security;
revoke all on public.site_analytics_settings from public, anon, authenticated;
grant select on public.site_analytics_settings to service_role;

create table public.site_visitor_days (
  visit_date date not null,
  visitor_hash text not null check (visitor_hash ~ '^[0-9a-f]{64}$'),
  primary key (visit_date, visitor_hash)
);
create index site_visitor_days_hash_idx on public.site_visitor_days(visitor_hash, visit_date);
alter table public.site_visitor_days enable row level security;
revoke all on public.site_visitor_days from public, anon, authenticated;
grant select, insert on public.site_visitor_days to service_role;

create or replace function public.record_site_visitor(visit_date_arg date, visitor_hash_arg text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare inserted_count integer;
begin
  if visit_date_arg is null or visit_date_arg <> timezone('Asia/Tokyo',now())::date
    or visitor_hash_arg is null or visitor_hash_arg !~ '^[0-9a-f]{64}$' then return false; end if;
  insert into public.site_visitor_days(visit_date,visitor_hash)
  values (visit_date_arg,visitor_hash_arg) on conflict do nothing;
  get diagnostics inserted_count = row_count;
  return inserted_count = 1;
end;
$$;
revoke all on function public.record_site_visitor(date,text) from public, anon, authenticated;
grant execute on function public.record_site_visitor(date,text) to service_role;

create or replace function public.get_site_unique_visitors(from_date date, to_date date)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'started_at', (select timezone('Asia/Tokyo',started_at)::date from public.site_analytics_settings where id='standard'),
    'period_unique_visitors', (select count(distinct visitor_hash) from public.site_visitor_days where visit_date between from_date and to_date),
    'cumulative_unique_visitors', (select count(distinct visitor_hash) from public.site_visitor_days),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('date',visit_date,'count',visitors) order by visit_date)
      from (select visit_date,count(*) as visitors from public.site_visitor_days
        where visit_date between from_date and to_date group by visit_date) as days),'[]'::jsonb)
  );
$$;
revoke all on function public.get_site_unique_visitors(date,date) from public, anon, authenticated;
grant execute on function public.get_site_unique_visitors(date,date) to service_role;

alter table public.article_daily_views add column page_view_count bigint not null default 0 check (page_view_count >= 0);
create or replace function public.increment_article_page_view(article_slug text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare target_article_id uuid; target_date date;
begin
  select id into target_article_id from public.articles where slug=article_slug
    and status='published' and deleted_at is null and published_at <= now() limit 1;
  if target_article_id is null then return false; end if;
  target_date := timezone('Asia/Tokyo',now())::date;
  insert into public.article_daily_views(article_id,view_date,page_view_count,updated_at)
  values(target_article_id,target_date,1,now()) on conflict(article_id,view_date)
  do update set page_view_count=public.article_daily_views.page_view_count+1,updated_at=now();
  return true;
end;
$$;
revoke all on function public.increment_article_page_view(text) from public, anon, authenticated;
grant execute on function public.increment_article_page_view(text) to service_role;

alter table public.site_daily_events drop constraint site_daily_events_name_valid;
alter table public.site_daily_events add constraint site_daily_events_name_valid check (event_name in (
  'page_view','home_view','crowd_forecast_view','plan_created','plan_image_saved','plan_shared','unique_visitor',
  'home_page_view','crowd_forecast_page_view'
));
create or replace function public.increment_site_analytics_event(site_event_name text)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare target_date date;
begin
  if site_event_name is null or site_event_name not in (
    'page_view','home_view','crowd_forecast_view','plan_created','plan_image_saved','plan_shared',
    'home_page_view','crowd_forecast_page_view'
  ) then return false; end if;
  target_date := timezone('Asia/Tokyo',now())::date;
  insert into public.site_daily_events(event_name,event_date,event_count,updated_at)
  values(site_event_name,target_date,1,now()) on conflict(event_name,event_date)
  do update set event_count=public.site_daily_events.event_count+1,updated_at=now();
  return true;
end;
$$;
revoke all on function public.increment_site_analytics_event(text) from public, anon, authenticated;
grant execute on function public.increment_site_analytics_event(text) to service_role;
