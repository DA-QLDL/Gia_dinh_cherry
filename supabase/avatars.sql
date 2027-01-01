-- Family-scoped avatars. No public URLs, no image data in auth tokens.
begin;
create table public.cherry_avatars (
 family_id uuid not null references public.families(id) on delete cascade,
 kind text not null check (kind in ('family','person')),
 subject_id uuid not null,
 photo text not null check (
   octet_length(photo) between 40 and 132000
   and photo ~ '^data:image/jpeg;base64,/9j/[a-zA-Z0-9+/]+={0,2}$'
 ),
 primary key (family_id,kind,subject_id),
 constraint family_subject check (kind='person' or subject_id=family_id)
);
alter table public.cherry_avatars enable row level security;
revoke all on public.cherry_avatars from public, anon, authenticated;
grant select,insert,delete on public.cherry_avatars to authenticated;
grant update(photo) on public.cherry_avatars to authenticated;
create policy avatar_read on public.cherry_avatars for select to authenticated
 using (private.is_family_member(family_id));
create policy avatar_insert on public.cherry_avatars for insert to authenticated
 with check (private.is_family_member(family_id) and (
  (kind='person' and subject_id=(select auth.uid())) or
  (kind='family' and subject_id=family_id and private.is_family_owner(family_id))
 ));
create policy avatar_update on public.cherry_avatars for update to authenticated
 using (private.is_family_member(family_id) and (
  (kind='person' and subject_id=(select auth.uid())) or
  (kind='family' and subject_id=family_id and private.is_family_owner(family_id))
 ))
 with check (private.is_family_member(family_id) and (
  (kind='person' and subject_id=(select auth.uid())) or
  (kind='family' and subject_id=family_id and private.is_family_owner(family_id))
 ));
create policy avatar_delete on public.cherry_avatars for delete to authenticated
 using (private.is_family_member(family_id) and (
  (kind='person' and subject_id=(select auth.uid())) or
  (kind='family' and subject_id=family_id and private.is_family_owner(family_id))
 ));
notify pgrst, 'reload schema';
commit;
