create table if not exists public.cherry_notifications (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 type text not null default 'info' check (type in ('info','reminder','budget','transaction')),
 title text not null check (char_length(title) between 1 and 160),
 body text not null default '' check (char_length(body) <= 1000),
 target text,
 dedupe_key text,
 read_at timestamptz,
 created_at timestamptz not null default now()
);
create index if not exists cherry_notifications_inbox on public.cherry_notifications(user_id, created_at desc);
create unique index if not exists cherry_notifications_dedupe on public.cherry_notifications(user_id, dedupe_key);
alter table public.cherry_notifications enable row level security;
revoke all on public.cherry_notifications from public, anon;
grant select, insert, update on public.cherry_notifications to authenticated;
drop policy if exists cherry_notifications_read on public.cherry_notifications;
create policy cherry_notifications_read on public.cherry_notifications for select to authenticated using (user_id = (select auth.uid()) and exists (select 1 from public.family_members fm where fm.family_id=cherry_notifications.family_id and fm.user_id=(select auth.uid())));
drop policy if exists cherry_notifications_insert on public.cherry_notifications;
create policy cherry_notifications_insert on public.cherry_notifications for insert to authenticated with check (user_id = (select auth.uid()) and exists (select 1 from public.family_members fm where fm.family_id=cherry_notifications.family_id and fm.user_id=(select auth.uid())));
drop policy if exists cherry_notifications_update on public.cherry_notifications;
create policy cherry_notifications_update on public.cherry_notifications for update to authenticated using (user_id = (select auth.uid()) and exists (select 1 from public.family_members fm where fm.family_id=cherry_notifications.family_id and fm.user_id=(select auth.uid()))) with check (user_id = (select auth.uid()) and exists (select 1 from public.family_members fm where fm.family_id=cherry_notifications.family_id and fm.user_id=(select auth.uid())));
do $ begin if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='cherry_notifications') then alter publication supabase_realtime add table public.cherry_notifications; end if; end $;