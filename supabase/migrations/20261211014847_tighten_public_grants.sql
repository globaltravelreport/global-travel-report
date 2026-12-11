-- Security hardening (11 Dec 2026).
-- RLS already blocks anon/authenticated writes because there are no write
-- policies, but the default grants still gave those roles INSERT/UPDATE/DELETE
-- plus TRUNCATE, TRIGGER and REFERENCES, which RLS does NOT cover.
-- The site's publishing automation uses the service role, which is unaffected.

-- Public content: read-only for visitors.
revoke all on table public.stories from anon, authenticated;
grant select on table public.stories to anon, authenticated;

revoke all on table public.rss_sources from anon, authenticated;
grant select on table public.rss_sources to anon, authenticated;

-- Internal pipeline tables: service role only.
revoke all on table public.story_drafts from anon, authenticated;
revoke all on table public.story_generation_jobs from anon, authenticated;
revoke all on table public.story_pipeline_runs from anon, authenticated;

-- Roles table: signed-in users may only read their own role (via RLS policy).
revoke all on table public.user_roles from anon, authenticated;
grant select on table public.user_roles to authenticated;

-- Trigger function: pin search_path (Supabase advisor 0011).
alter function public.set_story_generation_jobs_updated_at() set search_path = public, pg_temp;
