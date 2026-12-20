-- Change the standard prices for new Web sponsor estimates only.
-- Preserve any unrelated pricing entries and all existing contract snapshots.
update public.advertising_plans
set amounts = amounts || '{"3":9400,"6":17800,"12":33000}'::jsonb
where id = 'shop';

update public.advertising_plans
set amounts = amounts || '{"3":15700,"6":29700,"12":55000}'::jsonb
where id = 'banner';
