-- Committee approvals (one row per reviewer approval of a pending course
-- application or event). Staff-only floor, same shape as
-- 0019_pro_payments_rls.sql. The reviewer actions write and the reviewer pages
-- read server-side through Prisma (table owner, bypasses RLS); this denies the
-- anon/authenticated (supabase-js) roles everything except a REVIEWER or ADMIN
-- select. Providers never see who on the committee approved, or how many.

alter table public.review_approvals enable row level security;

drop policy if exists review_approvals_staff_select on public.review_approvals;
create policy review_approvals_staff_select
  on public.review_approvals
  for select
  to authenticated
  using (public.current_user_role() in ('ADMIN', 'REVIEWER'));
