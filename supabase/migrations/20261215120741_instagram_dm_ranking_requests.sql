begin;

alter table public.instagram_dm_deliveries
  add column requested_at timestamptz,
  add column requires_manual_review boolean not null default true;

-- Existing deliveries may have been handled by DM during the restriction.
-- Only deliveries received after the cutover start out eligible for automation.
alter table public.instagram_dm_deliveries
  alter column requires_manual_review set default false;

commit;
