-- ProTrack Pro payments (one row per paid Pro invoice). Admin-only floor, same
-- shape as 0017_admin_course_drafts_rls.sql. The webhook writes and the admin
-- revenue page reads server-side through Prisma (table owner, bypasses RLS);
-- this denies the anon/authenticated (supabase-js) roles everything except an
-- ADMIN select. Revenue figures are never shown to subscribers or companies.

alter table public.pro_payments enable row level security;

drop policy if exists pro_payments_admin_select on public.pro_payments;
create policy pro_payments_admin_select
  on public.pro_payments
  for select
  to authenticated
  using (public.current_user_role() = 'ADMIN');
