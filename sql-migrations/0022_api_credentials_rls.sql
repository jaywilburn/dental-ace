-- Provider certificate API credentials. Server-only floor: apply after the
-- Prisma migration 20261231120000_api_credentials, which already enables row
-- level security so the table is never open in between. It is repeated here so
-- the RLS inventory lists every table. Idempotent: re-running it is a no-op.
-- There are deliberately NO policies, not even an ADMIN select: the table holds
-- secret hashes, so no anon/authenticated (supabase-js) role may read or write
-- it. The app reaches it server-side through Prisma (table owner, bypasses RLS).

alter table public.api_credentials enable row level security;

revoke all on table public.api_credentials from anon, authenticated;
