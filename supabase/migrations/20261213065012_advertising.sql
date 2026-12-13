create table public.advertising_settings (
  id integer primary key check (id = 1),
  enabled boolean not null default true,
  shop_enabled boolean not null default true,
  banner_enabled boolean not null default true,
  mail_enabled boolean not null default true,
  media_enabled boolean not null default true,
  inquiry_enabled boolean not null default true,
  slide_seconds integer not null default 5 check (slide_seconds between 3 and 30),
  instagram_capacity integer not null default 2 check (instagram_capacity between 0 and 30),
  payment_reminder_day integer not null default 22 check (payment_reminder_day between 1 and 24),
  creative_reminder_day integer not null default 23 check (creative_reminder_day between 1 and 24),
  daily_mail_limit integer not null default 90 check (daily_mail_limit between 1 and 100),
  monthly_mail_limit integer not null default 2700 check (monthly_mail_limit between 1 and 3000),
  inquiry_retention_days integer not null default 730 check (inquiry_retention_days between 30 and 3650),
  terms_body text,
  terms_approved_at timestamptz,
  issuer jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
insert into public.advertising_settings(id) values (1);

create table public.advertising_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 1 and 40),
  enabled boolean not null default true,
  sort_order integer not null default 100
);
insert into public.advertising_categories(name, sort_order) values
 ('ホテル・旅館',10),('貸別荘・民泊',20),('カフェ・飲食店',30),('観光施設',40),
 ('レンタカー',50),('お土産・ショップ',60),('子供向けサービス',70),('その他',80);

create table public.advertising_plans (
  id text primary key,
  amounts jsonb not null default '{}',
  follower_half_yen integer check (follower_half_yen between 0 and 100),
  first_web_amount integer check (first_web_amount >= 0)
);
insert into public.advertising_plans values
 ('shop','{"1":3300,"3":9900,"6":18700,"12":33000}',null,null),
 ('banner','{"1":5500,"3":16500,"6":31900,"12":55000}',null,null),
 ('article-material','{"1":16500}',null,null),('article-visit','{"1":33000}',null,null),
 ('ig-story','{}',2,null),('ig-feed','{}',6,null),('ig-reel','{}',6,null),
 ('ig-feed-story','{}',7,null),('ig-reel-story','{}',7,null),('ig-visit','{}',null,null),
 ('set-light','{}',2,2200),('set-standard','{}',6,3300),('set-reel','{}',6,3300),
 ('set-experience','{}',null,null);

create table public.advertising_placements (
  id text primary key,
  kind text not null check (kind in ('shop','banner')),
  enabled boolean not null default true,
  show_recruitment boolean not null default false
);
insert into public.advertising_placements(id,kind) values
 ('home-schedule','shop'),('home-latest','banner'),('crowd-calendar','banner'),('article-end','banner');

create table public.advertising_campaigns (
  id uuid primary key default gen_random_uuid(),
  plan_id text not null references public.advertising_plans check (plan_id in ('shop','banner')),
  enabled boolean not null default false,
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  capacity integer not null check (capacity between 1 and 1000),
  discount integer not null check (discount > 0),
  new_only boolean not null default true,
  first_month_only boolean not null default true,
  stackable boolean not null default false
);
insert into public.advertising_campaigns(plan_id,starts_on,ends_on,capacity,discount) values
 ('shop',current_date,current_date,6,1100),('banner',current_date,current_date,3,2200);

create table public.advertisers (
  id uuid primary key default gen_random_uuid(),
  name text not null, contact text not null, email text not null,
  phone text, website text, instagram text, industry text, address text, notes text,
  created_at timestamptz not null default now()
);
create index advertisers_email_idx on public.advertisers(lower(email));

create table public.advertising_inquiries (
  id uuid primary key,
  number bigint generated always as identity unique,
  advertiser_id uuid references public.advertisers,
  name text not null, contact text not null, email text not null,
  phone text, website text, instagram text, industry text not null,
  plan_id text not null references public.advertising_plans,
  start_month date, months integer, message text not null, consent_at timestamptz not null default now(),
  estimate jsonb not null, created_at timestamptz not null default now()
);
create index advertising_inquiries_advertiser_idx on public.advertising_inquiries(advertiser_id);
create index advertising_inquiries_created_idx on public.advertising_inquiries(created_at);
create table public.advertising_limits (
  scope text not null, key text not null, bucket timestamptz not null, count integer not null,
  primary key(scope,key,bucket)
);

create table public.advertising_contracts (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity unique,
  advertiser_id uuid not null references public.advertisers,
  plan_id text not null references public.advertising_plans,
  campaign_id uuid references public.advertising_campaigns,
  renewal_of uuid references public.advertising_contracts,
  article_id uuid references public.articles on delete set null,
  kind text generated always as (case when plan_id in ('shop','set-light') then 'shop' when plan_id in ('banner','set-standard','set-reel','set-experience') then 'banner' end) stored,
  instagram boolean generated always as (plan_id like 'ig-%' or plan_id like 'set-%') stored,
  start_month date not null check (extract(day from start_month)=1),
  months integer not null check (months in (1,3,6,12)),
  check (plan_id not in ('set-light','set-standard','set-reel') or months in (1,3)),
  check (plan_id in ('shop','banner','set-light','set-standard','set-reel','set-experience') or months=1),
  started_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > started_at),
  state text not null default 'draft' check (state in ('draft','held','agreed','approved','cancelled')),
  hold_until timestamptz,
  reviewed_at timestamptz,
  approved_at timestamptz,
  stopped boolean not null default false,
  update_expected boolean not null default false,
  payment_due date not null,
  creative_due date not null,
  terms_snapshot jsonb not null,
  web_amount integer not null check (web_amount >= 0),
  instagram_amount integer not null check (instagram_amount >= 0),
  article_amount integer not null check (article_amount >= 0),
  total integer generated always as (web_amount+instagram_amount+article_amount) stored,
  paid integer not null default 0 check (paid >= 0),
  public_since timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index advertising_contracts_range_idx on public.advertising_contracts(kind,start_month,ends_at) where state in ('held','agreed','approved');
create index advertising_contracts_advertiser_idx on public.advertising_contracts(advertiser_id,campaign_id);
create index advertising_contracts_reporting_idx on public.advertising_contracts(ends_at,started_at) where public_since is not null;

create table public.advertising_payments (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.advertising_contracts,
  received_on date not null,
  amount integer not null check (amount > 0),
  notes text,
  created_at timestamptz not null default now()
);
create index advertising_payments_contract_idx on public.advertising_payments(contract_id);

create table public.advertising_creatives (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.advertising_contracts,
  category_id uuid references public.advertising_categories,
  mode text not null check (mode in ('shop','image','template')),
  image_path text not null,
  name text not null,
  description text not null default '' check (char_length(description) <= 40),
  subcopy text not null default '',
  offer text not null default '',
  alt text not null,
  credit text not null default '',
  color text not null default '#fff0f5',
  link_url text not null check (link_url ~ '^https?://'),
  licensed boolean not null,
  status text not null default 'draft' check (status in ('draft','approved','archived')),
  approved_at timestamptz,
  stopped boolean not null default false,
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at),
  check (status <> 'approved' or licensed)
);
create index advertising_creatives_contract_idx on public.advertising_creatives(contract_id);
create index advertising_creatives_current_idx on public.advertising_creatives(contract_id,approved_at desc) where status='approved';

create table public.advertising_daily_stats (
  contract_id uuid not null references public.advertising_contracts,
  creative_id uuid not null references public.advertising_creatives,
  placement_id text not null references public.advertising_placements,
  day date not null,
  impressions bigint not null default 0,
  clicks bigint not null default 0,
  primary key(contract_id,day,creative_id,placement_id)
);
create table public.advertising_delivery_days (
  contract_id uuid not null references public.advertising_contracts,
  placement_id text not null references public.advertising_placements,
  day date not null,
  primary key(contract_id,day,placement_id)
);
create table public.advertising_event_keys (
  id text primary key,
  expires_at timestamptz not null
);
create index advertising_event_keys_expiry_idx on public.advertising_event_keys(expires_at);

create table public.advertising_follower_snapshots (
  id uuid primary key default gen_random_uuid(),
  count integer not null check (count between 0 and 100000000),
  source text not null check (source in ('manual','instagram')),
  acquired_at timestamptz not null default now()
);
create index advertising_followers_date_idx on public.advertising_follower_snapshots(acquired_at desc);

create table public.advertising_media_metrics (
  id uuid primary key default gen_random_uuid(),
  month date not null check (extract(day from month)=1),
  metric text not null,
  value jsonb not null,
  source text not null check (source in ('ga4','search-console','instagram')),
  method text not null check (method in ('manual','api')),
  period_start date not null,
  period_end date not null check (period_end >= period_start),
  acquired_at timestamptz not null default now(),
  published boolean not null default false,
  hidden boolean not null default false,
  provisional boolean not null default true
);
create index advertising_media_month_idx on public.advertising_media_metrics(month desc,metric,acquired_at desc);

create table public.instagram_pr_projects (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.advertising_contracts,
  format text not null check (format in ('story','feed','reel')),
  assets_ready boolean not null default false,
  content_approved boolean not null default false,
  shoot_on date, scheduled_on date, posted_at timestamptz, post_url text, media_id text,
  revision_count integer not null default 0 check (revision_count >= 0),
  report_on date, insights jsonb not null default '{}',
  insights_at timestamptz,
  insights_confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  unique(contract_id,format)
);

create table public.advertising_documents (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity unique,
  contract_id uuid not null references public.advertising_contracts,
  kind text not null check (kind in ('quote','invoice','receipt')),
  replaces uuid references public.advertising_documents,
  correction text,
  snapshot jsonb not null,
  issued_at timestamptz not null default now()
);
create index advertising_documents_contract_idx on public.advertising_documents(contract_id);

create table public.advertising_reports (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.advertising_contracts,
  kind text not null,
  period date not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  unique(contract_id,kind,period)
);

create table public.advertising_integration_secrets (
  id text primary key,
  encrypted text not null,
  expires_at timestamptz not null
);

create table public.advertising_email_jobs (
  id uuid primary key default gen_random_uuid(),
  job_key text not null unique,
  kind text not null,
  contract_id uuid references public.advertising_contracts,
  inquiry_id uuid references public.advertising_inquiries on delete set null,
  document_id uuid references public.advertising_documents,
  recipient text not null,
  reply_to text,
  subject text not null,
  html text not null,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed','uncertain','obsolete')),
  due_at timestamptz not null default now(),
  first_sent_at timestamptz,
  sent_at timestamptz,
  message_id text,
  attempts integer not null default 0,
  error text,
  payload jsonb
);
create index advertising_email_jobs_due_idx on public.advertising_email_jobs(due_at) where status in ('pending','sending');
create index advertising_email_jobs_count_idx on public.advertising_email_jobs(first_sent_at) where first_sent_at is not null;
create table public.advertising_email_logs (
  id bigint generated always as identity primary key,
  job_id uuid not null references public.advertising_email_jobs,
  outcome text not null,
  code text,
  created_at timestamptz not null default now()
);
create index advertising_email_logs_job_idx on public.advertising_email_logs(job_id);

create table public.advertising_job_logs (
  key text primary key,
  kind text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean,
  error text
);
create index advertising_job_logs_kind_idx on public.advertising_job_logs(kind,started_at desc);
create table public.advertising_audit_logs (
  id bigint generated always as identity primary key,
  actor uuid,
  entity text not null,
  entity_id text,
  action text not null,
  created_at timestamptz not null default now()
);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('advertising-images','advertising-images',false,524288,array['image/webp']);

create function public.advertising_contract_guard() returns trigger
language plpgsql set search_path = '' as $$
declare bucket_kind text; uses_instagram boolean; occupied integer; limit_ integer;
  month_ date; month_end date; campaign public.advertising_campaigns;
begin
  -- Serialize all capacity/state changes (including campaign and Instagram quotas).
  perform pg_advisory_xact_lock(175901,1);
  bucket_kind := case when new.plan_id in ('shop','set-light') then 'shop' when new.plan_id in ('banner','set-standard','set-reel','set-experience') then 'banner' end;
  uses_instagram := new.plan_id like 'ig-%' or new.plan_id like 'set-%';
  month_end := (new.start_month + make_interval(months => new.months))::date;
  new.started_at := new.start_month::timestamp at time zone 'Asia/Tokyo';
  new.ends_at := month_end::timestamp at time zone 'Asia/Tokyo';
  new.updated_at := clock_timestamp();
  if tg_op='UPDATE' then
    if (new.advertiser_id,new.plan_id,new.start_month,new.months,new.web_amount,new.instagram_amount,new.article_amount,new.terms_snapshot,new.campaign_id)
      is distinct from (old.advertiser_id,old.plan_id,old.start_month,old.months,old.web_amount,old.instagram_amount,old.article_amount,old.terms_snapshot,old.campaign_id) then
      raise exception 'contract_snapshot_immutable';
    end if;
    if new.state <> old.state and not (
      (old.state='draft' and new.state in ('held','agreed','cancelled')) or
      (old.state='held' and new.state in ('draft','agreed','cancelled')) or
      (old.state='agreed' and new.state in ('approved','cancelled')) or
      (old.state='approved' and new.state='cancelled')
    ) then raise exception 'invalid_contract_transition'; end if;
  elsif new.state <> 'draft' then raise exception 'invalid_contract_transition';
  end if;
  if new.state='held' and (new.hold_until is null or new.hold_until <= statement_timestamp()) then
    raise exception 'invalid_hold';
  end if;
  if new.state='approved' and (tg_op='INSERT' or old.state <> 'approved') then
    if new.paid < new.web_amount + new.instagram_amount + new.article_amount or new.reviewed_at is null then raise exception 'approval_requirements'; end if;
    if bucket_kind is not null and not exists (
      select 1 from public.advertising_creatives c where c.contract_id=new.id and c.status='approved' and c.licensed and not c.stopped
        and (c.ends_at is null or c.ends_at>greatest(new.started_at,now()))
        and (c.starts_at is null or c.starts_at<new.ends_at)
    ) then raise exception 'creative_required'; end if;
    new.approved_at := clock_timestamp();
  end if;
  if new.state in ('held','agreed','approved') and (tg_op='INSERT' or new.state is distinct from old.state or new.hold_until is distinct from old.hold_until) then
    if bucket_kind is not null then
      for month_ in select generate_series(new.start_month::timestamp, month_end::timestamp - interval '1 month', interval '1 month')::date loop
        select count(*) into occupied from public.advertising_contracts c
        where c.id<>new.id and c.kind=bucket_kind and c.start_month<=month_ and c.ends_at>(month_::timestamp at time zone 'Asia/Tokyo')
         and (c.state in ('agreed','approved') or (c.state='held' and c.hold_until > statement_timestamp()));
        if occupied >= (case when bucket_kind='shop' then 6 else 3 end) then raise exception 'advertising_capacity'; end if;
      end loop;
    end if;
    if uses_instagram then
      select instagram_capacity into limit_ from public.advertising_settings where id=1;
      select count(*) into occupied from public.advertising_contracts c where c.id<>new.id and c.instagram and c.start_month=new.start_month
       and (c.state in ('agreed','approved') or (c.state='held' and c.hold_until>statement_timestamp()));
      if occupied >= limit_ then raise exception 'instagram_capacity'; end if;
    end if;
    if new.campaign_id is not null and (new.state='held' or old.state in ('draft','held')) then
      select * into campaign from public.advertising_campaigns where id=new.campaign_id;
      if not campaign.enabled or campaign.plan_id<>bucket_kind or (now() at time zone 'Asia/Tokyo')::date not between campaign.starts_on and campaign.ends_on then
        raise exception 'campaign_unavailable';
      end if;
      select count(*) into occupied from public.advertising_contracts c where c.id<>new.id and c.campaign_id=new.campaign_id
       and (c.state in ('agreed','approved') or (c.state='held' and c.hold_until>statement_timestamp()));
      if occupied>=campaign.capacity or exists (
        select 1 from public.advertising_contracts c where c.id<>new.id and c.advertiser_id=new.advertiser_id
          and (c.campaign_id=new.campaign_id or (campaign.new_only and c.state in ('agreed','approved')))
          and (c.state in ('agreed','approved') or (c.state='held' and c.hold_until>statement_timestamp()))
      ) then raise exception 'campaign_unavailable'; end if;
    end if;
  end if;
  return new;
end $$;
create trigger advertising_contract_guard before insert or update on public.advertising_contracts
 for each row execute function public.advertising_contract_guard();

create function public.advertising_apply_payment() returns trigger
language plpgsql set search_path = '' as $$
begin
  update public.advertising_contracts
  set paid=paid+new.amount where id=new.contract_id and state in ('agreed','approved') and paid+new.amount<=total;
  if not found then raise exception 'invalid_payment'; end if;
  return new;
end $$;
create trigger advertising_apply_payment after insert on public.advertising_payments
 for each row execute function public.advertising_apply_payment();

create function public.advertising_approve_creative(creative uuid) returns void
language plpgsql set search_path = '' as $$
declare contract uuid;
begin
  select contract_id into contract from public.advertising_creatives where id=creative and licensed and status='draft';
  if not found then raise exception 'invalid_creative'; end if;
  perform 1 from public.advertising_contracts where id=contract for update;
  if not exists(select 1 from public.advertising_creatives where id=creative and status='draft') then raise exception 'invalid_creative'; end if;
  update public.advertising_creatives set status='approved',approved_at=clock_timestamp() where id=creative;
end $$;

create function public.advertising_availability(first_month date, month_count integer default 6)
returns table(month date, shop integer, banner integer)
language sql stable set search_path = '' as $$
  select m::date,
   (6-count(c.id) filter (where c.kind='shop'))::int,
   (3-count(c.id) filter (where c.kind='banner'))::int
  from generate_series(date_trunc('month',first_month::timestamp), date_trunc('month',first_month::timestamp)+make_interval(months=>least(month_count,12)-1), interval '1 month') m
  left join public.advertising_contracts c on c.kind is not null and c.start_month<=m::date
    and c.ends_at > (m at time zone 'Asia/Tokyo')
    and (c.state in ('agreed','approved') or (c.state='held' and c.hold_until>now()))
  group by m order by m
$$;

create function public.advertising_live(positions text[])
returns table(placement text, recruitment boolean, seconds integer, ad jsonb)
language sql stable set search_path = '' as $$
  select p.id, s.enabled and p.enabled and s.banner_enabled and p.show_recruitment, s.slide_seconds, data.ad
  from public.advertising_placements p cross join public.advertising_settings s
  left join lateral (
    select jsonb_build_object('id',a.id,'mode',a.mode,'name',a.name,'description',a.description,'subcopy',a.subcopy,
      'offer',a.offer,'alt',a.alt,'credit',a.credit,'color',a.color,'href',a.link_url,'category',cat.name,
      'expiresAt',least(c.ends_at,a.ends_at)) ad
    from public.advertising_contracts c
    join lateral (
      select * from public.advertising_creatives version
      where version.contract_id=c.id and version.status='approved'
        and (version.starts_at is null or now()>=version.starts_at) and (version.ends_at is null or now()<version.ends_at)
      order by version.approved_at desc nulls last, version.id limit 1
    ) a on true
    left join public.advertising_categories cat on cat.id=a.category_id
    where c.kind=p.kind and c.state='approved' and c.paid>=c.total and c.reviewed_at is not null and c.approved_at is not null
      and now()>=c.started_at and now()<c.ends_at and not c.stopped
      and a.status='approved' and a.licensed and not a.stopped
      and (p.kind='shop' and s.shop_enabled and a.mode='shop' or p.kind='banner' and s.banner_enabled and a.mode<>'shop')
      and s.enabled and p.enabled
  ) data on true where p.id=any(positions) and s.id=1
$$;

create function public.advertising_rate(scope_ text,key_ text,seconds_ integer,limit_ integer) returns boolean
language sql set search_path = '' as $$
  insert into public.advertising_limits(scope,key,bucket,count)
  values(scope_,key_,to_timestamp(floor(extract(epoch from now())/seconds_)*seconds_),1)
  on conflict(scope,key,bucket) do update set count=least(public.advertising_limits.count+1,limit_+1)
  returning count<=limit_
$$;

create function public.advertising_record(events jsonb) returns integer
language plpgsql set search_path = '' as $$
declare n integer;
begin
  if jsonb_array_length(events)>30 then raise exception 'batch_too_large'; end if;
  with eligible as materialized (
    select e.*,c.contract_id
    from jsonb_to_recordset(events) e(event_id text,creative_id uuid,placement text,event_type text)
    join public.advertising_creatives c on c.id=e.creative_id
    join public.advertising_live(array['home-latest','home-schedule','crowd-calendar','article-end']) a
      on a.placement=e.placement and a.ad->>'id'=e.creative_id::text
    where e.event_type in ('impression','click')
  ), dedup as (
    insert into public.advertising_event_keys(id,expires_at)
    select event_id,now()+interval '3 hours' from eligible on conflict do nothing returning id
  ), inserted as (
    insert into public.advertising_daily_stats(contract_id,creative_id,placement_id,day,impressions,clicks)
    select e.contract_id,e.creative_id,e.placement,(now() at time zone 'Asia/Tokyo')::date,
      count(*) filter(where event_type='impression'),count(*) filter(where event_type='click')
    from (select distinct on(event_id) * from eligible) e join dedup d on d.id=e.event_id
    group by e.contract_id,e.creative_id,e.placement order by e.contract_id,e.creative_id,e.placement
    on conflict(contract_id,day,creative_id,placement_id) do update
     set impressions=public.advertising_daily_stats.impressions+excluded.impressions, clicks=public.advertising_daily_stats.clicks+excluded.clicks
    returning contract_id
  )
  select count(*) into n from inserted;
  return n;
end $$;

create function public.advertising_submit(inquiry jsonb, emails jsonb) returns bigint
language plpgsql set search_path = '' as $$
declare n bigint; iid uuid := (inquiry->>'id')::uuid;
begin
  if not exists(select 1 from public.advertising_settings where id=1 and enabled and inquiry_enabled) then raise exception 'inquiries_closed'; end if;
  insert into public.advertising_inquiries(id,name,contact,email,phone,website,instagram,industry,plan_id,start_month,months,message,estimate)
  select iid,x.name,x.contact,x.email,x.phone,x.website,x.instagram,x.industry,x.plan_id,x.start_month,x.months,x.message,x.estimate
  from jsonb_to_record(inquiry) x(name text,contact text,email text,phone text,website text,instagram text,industry text,plan_id text,start_month date,months integer,message text,estimate jsonb)
  on conflict(id) do nothing returning number into n;
  if n is null then
    select number into n from public.advertising_inquiries where id=iid and email=inquiry->>'email';
    return n;
  end if;
  insert into public.advertising_email_jobs(job_key,kind,inquiry_id,recipient,reply_to,subject,html)
  select 'inquiry:'||iid||':'||e.kind,e.kind,iid,e.recipient,e.reply_to,e.subject,replace(e.html,'[[HP_INQUIRY_NUMBER]]',n::text)
  from jsonb_to_recordset(emails) e(kind text,recipient text,reply_to text,subject text,html text);
  return n;
end $$;

create function public.advertising_claim_email(only_inquiry uuid default null)
returns setof public.advertising_email_jobs
language plpgsql set search_path = '' as $$
declare s public.advertising_settings; day_start timestamptz; month_start timestamptz; available integer;
begin
  perform pg_advisory_xact_lock(175901,2);
  select * into s from public.advertising_settings where id=1;
  if not s.enabled or not s.mail_enabled then return; end if;
  if only_inquiry is null then
    update public.advertising_email_jobs j set status='obsolete', error='condition_no_longer_applies'
    from public.advertising_contracts c where j.contract_id=c.id and j.status='pending' and j.first_sent_at is null and (
      (j.kind='started' and (
        c.state<>'approved' or (now() at time zone 'Asia/Tokyo')::date >= (c.start_month+interval '1 month')::date
        or not exists (
          select 1 from public.advertising_live(array['home-schedule','home-latest','crowd-calendar','article-end']) l
          join public.advertising_creatives a on l.ad->>'id'=a.id::text where a.contract_id=c.id
        )
      ))
      or (j.kind='payment-reminder' and (c.state<>'agreed' or c.paid>=c.total or c.payment_due<=(now() at time zone 'Asia/Tokyo')::date))
      or (j.kind='creative-reminder' and (c.state<>'agreed' or c.reviewed_at is not null or c.creative_due<=(now() at time zone 'Asia/Tokyo')::date
        or exists(select 1 from public.advertising_creatives a where a.contract_id=c.id)
        or exists(select 1 from public.instagram_pr_projects p where p.contract_id=c.id and p.assets_ready)))
    );
  end if;
  update public.advertising_email_jobs set status='uncertain', error='idempotency_window_expired'
  where status in ('sending','pending') and first_sent_at <= now()-interval '23 hours';
  day_start := date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
  month_start := date_trunc('month',now() at time zone 'UTC') at time zone 'UTC';
  select least(s.daily_mail_limit-count(*) filter (where first_sent_at>=day_start),s.monthly_mail_limit-count(*))
    into available from public.advertising_email_jobs where first_sent_at>=month_start;
  return query
    update public.advertising_email_jobs j set status='sending',attempts=j.attempts+1,
      due_at=now()+interval '3 minutes',first_sent_at=coalesce(j.first_sent_at,now())
    from (
      select id from public.advertising_email_jobs
      where status in ('pending','sending') and due_at<=now() and first_sent_at is not null
        and (only_inquiry is null or inquiry_id=only_inquiry)
      order by due_at limit 4 for update skip locked
    ) pick where j.id=pick.id returning j.*;
  return query
    update public.advertising_email_jobs j set status='sending',attempts=j.attempts+1,
      due_at=now()+interval '3 minutes',first_sent_at=now()
    from (
      select id from public.advertising_email_jobs
      where status='pending' and due_at<=now() and first_sent_at is null
        and (only_inquiry is null or inquiry_id=only_inquiry)
      order by due_at limit greatest(0,least(available,8)) for update skip locked
    ) pick where j.id=pick.id returning j.*;
end $$;

create function public.advertising_finish_email(job uuid, attempt integer, outcome text, code text, message text)
returns void language plpgsql set search_path = '' as $$
begin
  update public.advertising_email_jobs set status=outcome, error=code, message_id=message,
    due_at=now()+make_interval(mins=>least(240,5*(1<<least(attempt,6)))),
    sent_at=case when outcome='sent' then now() end,
    payload=case when outcome='sent' then null else payload end
    where id=job and attempts=attempt and status='sending';
  if found then insert into public.advertising_email_logs(job_id,outcome,code) values(job,outcome,code); end if;
end $$;

create function public.advertising_public_metrics(first_month date)
returns setof public.advertising_media_metrics language sql stable set search_path = '' as $$
  select m.* from (
    select distinct on (month,metric) * from public.advertising_media_metrics
    where published and month>=first_month
    order by month,metric,(method='manual') desc,acquired_at desc,id desc
  ) m where not m.hidden order by m.month desc,m.metric
$$;

create function public.advertising_convert_inquiry(inquiry uuid)
returns uuid language plpgsql set search_path = '' as $$
declare item public.advertising_inquiries; advertiser uuid;
begin
  select * into item from public.advertising_inquiries where id=inquiry for update;
  if not found or item.email='' then raise exception 'inquiry_unavailable'; end if;
  if item.advertiser_id is not null then return item.advertiser_id; end if;
  insert into public.advertisers(name,contact,email,phone,website,instagram,industry)
  values(item.name,item.contact,item.email,item.phone,item.website,item.instagram,item.industry) returning id into advertiser;
  update public.advertising_inquiries set advertiser_id=advertiser where id=inquiry;
  return advertiser;
end $$;

create function public.advertising_save_report(contract uuid, type_ text, period_ date, data_ jsonb, mail jsonb)
returns void language plpgsql set search_path = '' as $$
declare report uuid;
begin
  insert into public.advertising_reports(contract_id,kind,period,data) values(contract,type_,period_,data_)
    on conflict do nothing returning id into report;
  if report is not null then
    insert into public.advertising_email_jobs(job_key,kind,contract_id,recipient,reply_to,subject,html)
    values ('report:'||contract::text||':'||type_||':'||period_::text,type_,contract,mail->>'recipient',mail->>'reply_to',mail->>'subject',mail->>'html');
  end if;
end $$;

create function public.advertising_publish_metrics(month_ date) returns void language sql set search_path = '' as $$
  with latest as (
    select distinct on (metric) id,method from public.advertising_media_metrics
    where month=month_ order by metric, (method='manual') desc, acquired_at desc,id desc
  )
  update public.advertising_media_metrics m set published=true, provisional=false
  from latest l where m.id=l.id and l.method='api'
$$;

create function public.advertising_observe_live() returns void
language sql set search_path = '' as $$
  with live as materialized (
    select a.contract_id,l.placement from public.advertising_live(array['home-schedule','home-latest','crowd-calendar','article-end']) l
    join public.advertising_creatives a on a.id::text=l.ad->>'id'
  ), delivered as (
    insert into public.advertising_delivery_days(contract_id,placement_id,day)
    select contract_id,placement,(now() at time zone 'Asia/Tokyo')::date from live on conflict do nothing
  )
  update public.advertising_contracts c set public_since=now()
  where c.public_since is null and c.id in (select contract_id from live)
$$;

create function public.advertising_claim_job(key_ text, kind_ text, until_ timestamptz)
returns boolean language sql set search_path = '' as $$
  with claimed as (
    insert into public.advertising_job_logs(key,kind,started_at,finished_at,ok)
    values(key_,kind_,now(),until_,null)
    on conflict(key) do update set started_at=now(),finished_at=until_,ok=null,error=null
    where public.advertising_job_logs.ok is distinct from true
      and (public.advertising_job_logs.ok=false or public.advertising_job_logs.finished_at<=now())
    returning 1
  ) select exists(select 1 from claimed)
$$;

create function public.advertising_cleanup() returns void
language sql set search_path = '' as $$
  update public.advertising_contracts set state='draft',hold_until=null where state='held' and hold_until<=now();
  delete from public.advertising_event_keys where expires_at<=now();
  delete from public.advertising_limits where bucket<now()-interval '2 days';
  delete from public.advertising_email_logs where created_at<now()-interval '180 days';
  delete from public.advertising_job_logs where started_at<now()-interval '180 days';
  with old as (select i.id from public.advertising_inquiries i cross join public.advertising_settings s
    where i.created_at<now()-make_interval(days=>s.inquiry_retention_days) and i.advertiser_id is null
      and i.name<>'（保存期限経過）')
  update public.advertising_email_jobs set recipient='',reply_to=null,html='',payload=null
    where inquiry_id in (select id from old) and status in ('sent','failed','uncertain','obsolete');
  update public.advertising_inquiries i set name='（保存期限経過）',contact='',email='',phone=null,website=null,instagram=null,message=''
    from public.advertising_settings s where i.created_at<now()-make_interval(days=>s.inquiry_retention_days) and i.advertiser_id is null
      and i.name<>'（保存期限経過）' and not exists(select 1 from public.advertising_email_jobs j where j.inquiry_id=i.id and j.status in ('pending','sending'));
$$;

do $$
declare obj record;
begin
  for obj in select tablename from pg_tables where schemaname='public'
   and (tablename like 'advertising\_%' or tablename in ('advertisers','instagram_pr_projects')) loop
    execute format('alter table public.%I enable row level security',obj.tablename);
    execute format('revoke all on public.%I from public, anon, authenticated',obj.tablename);
    execute format('grant select, insert, update, delete on public.%I to service_role',obj.tablename);
  end loop;
  for obj in select p.oid::regprocedure as signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname like 'advertising\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated',obj.signature);
    execute format('grant execute on function %s to service_role',obj.signature);
  end loop;
end $$;
