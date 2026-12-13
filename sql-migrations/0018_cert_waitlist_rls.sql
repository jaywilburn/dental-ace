-- Certificate waitlist (students turned away by a zero cert balance who asked
-- to be told when certificates are back). Admin-only floor, same shape as
-- 0017_admin_course_drafts_rls.sql. All reads and writes run server-side through
-- Prisma (table owner, bypasses RLS); this is the floor for the anon and
-- authenticated (supabase-js) roles. The rows hold attendee names and emails,
-- so there is no company policy and no client write.

alter table public.cert_waitlist_entries enable row level security;

drop policy if exists cert_waitlist_entries_admin_select on public.cert_waitlist_entries;
create policy cert_waitlist_entries_admin_select
  on public.cert_waitlist_entries
  for select
  to authenticated
  using (public.current_user_role() = 'ADMIN');
