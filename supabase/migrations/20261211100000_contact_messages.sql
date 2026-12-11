-- Contact form messages (11 Dec 2026).
-- Stored by /api/contact using the server-side service role key.
-- RLS is on with NO policies and anon/authenticated have no grants, so only the
-- service role (which bypasses RLS) can read or write this table.

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 200),
  email text not null check (char_length(email) between 3 and 254),
  subject text check (subject is null or char_length(subject) <= 300),
  message text not null check (char_length(message) between 1 and 5000),
  ip_hash text,
  user_agent text check (user_agent is null or char_length(user_agent) <= 300),
  status text not null default 'new' check (status in ('new', 'read', 'replied', 'spam'))
);

alter table public.contact_messages enable row level security;

revoke all on table public.contact_messages from anon, authenticated;

create index if not exists contact_messages_created_at_idx
  on public.contact_messages (created_at desc);
