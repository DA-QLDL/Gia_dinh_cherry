-- The VAPID private key is provisioned out of band in Vault, never committed.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table public.cherry_push_devices (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 subscription jsonb not null,
 created_at timestamptz not null default now(),
 last_test timestamptz,
 last_sent date,
 constraint valid_subscription check (
   octet_length(subscription::text)<4096
   and coalesce(subscription->>'endpoint','') ~ '^https://(fcm[.]googleapis[.]com|updates[.]push[.]services[.]mozilla[.]com|([a-z0-9-]+[.])?push[.]apple[.]com|([a-z0-9-]+[.])?notify[.]windows[.]com)/[a-zA-Z0-9._~/:?&=%+-]+$'
   and coalesce(subscription#>>'{keys,p256dh}','') ~ '^[a-zA-Z0-9_-]{87}={0,2}$'
   and coalesce(subscription#>>'{keys,auth}','') ~ '^[a-zA-Z0-9_-]{22}={0,2}$'
 )
);
create unique index cherry_push_endpoint on public.cherry_push_devices ((subscription->>'endpoint'));
create index cherry_push_owner on public.cherry_push_devices(user_id);
alter table public.cherry_push_devices enable row level security;
revoke all on public.cherry_push_devices from public, anon, authenticated, service_role;
grant select(id),insert(id,subscription),delete on public.cherry_push_devices to authenticated;
grant select,update(last_test,last_sent),delete on public.cherry_push_devices to service_role;
create policy device_read on public.cherry_push_devices for select to authenticated using(user_id=(select auth.uid()));
create policy device_register on public.cherry_push_devices for insert to authenticated with check(user_id=(select auth.uid()));
create policy device_remove on public.cherry_push_devices for delete to authenticated using(user_id=(select auth.uid()));

-- One-use, short-lived dispatch tickets. No reusable credentials in the HTTP queue.
create table public.cherry_push_tickets(digest bytea primary key,expires timestamptz not null);
alter table public.cherry_push_tickets enable row level security;
revoke all on public.cherry_push_tickets from public,anon,authenticated,service_role;
grant select,delete on public.cherry_push_tickets to service_role;
create function public.cherry_push_batch(job_secret text, test_user uuid, test_device uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare

 configs jsonb;
 result jsonb;
 local_day date := (timezone('Asia/Ho_Chi_Minh',now()))::date;
begin
 if test_user is null then
  delete from public.cherry_push_tickets where digest=sha256(convert_to(job_secret,'UTF8')) and expires>now();
  if not found then return null; end if;
  if extract(hour from timezone('Asia/Ho_Chi_Minh',now()))<>21 then return jsonb_build_object('devices','[]'::jsonb); end if;
  with due as (
    update public.cherry_push_devices set last_sent=local_day where last_sent is distinct from local_day
    returning id,subscription
  ) select jsonb_agg(to_jsonb(due)) into result from due;
 else
  with requested as (
    update public.cherry_push_devices set last_test=now()
    where id=test_device and user_id=test_user and (last_test is null or last_test<now()-interval '30 seconds')
    returning id,subscription
  ) select jsonb_agg(to_jsonb(requested)) into result from requested;
 end if;
 if result is null then return jsonb_build_object('devices','[]'::jsonb); end if;
 select decrypted_secret::jsonb into configs from vault.decrypted_secrets where name='cherry_push_keys';
 if configs is null then raise exception 'Missing web push configuration'; end if;
 return jsonb_build_object('devices',result,'keys',configs);
end $$;

revoke all on function public.cherry_push_batch(text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.cherry_push_batch(text,uuid,uuid) to service_role;

-- Configure vault secret cherry_push_keys as JSON with publicKey and privateKey before using the sender.
-- pg_cron is GMT. 14:00 UTC = 21:00 in Vietnam.
select cron.schedule('cherry-reminder','0 14 * * *',$job$
do $trigger$
declare token text := encode(extensions.gen_random_bytes(32),'hex');
begin
 delete from public.cherry_push_tickets where expires<=now();
 insert into public.cherry_push_tickets(digest,expires) values(sha256(convert_to(token,'UTF8')),now()+interval '90 seconds');
 perform net.http_post(
  url := 'https://etquaqwhcghueiyebqdu.supabase.co/functions/v1/cherry-reminder',
  headers := jsonb_build_object('Content-Type','application/json','x-cherry-job',token),
  body := '{}'::jsonb, timeout_milliseconds := 30000);
end $trigger$;
$job$);
notify pgrst, 'reload schema';
