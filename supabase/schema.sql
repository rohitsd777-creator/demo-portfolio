-- Run this once in Supabase Dashboard -> SQL Editor

create table if not exists public.portfolio_data (
    id text primary key,
    data jsonb not null,
    updated_at timestamptz not null default now()
);

-- Enable Row Level Security with no public policies so only
-- your backend's SUPABASE_SERVICE_ROLE_KEY can read/write this table.
alter table public.portfolio_data enable row level security;

-- Image Uploads Setup:
-- In Supabase Dashboard -> Storage -> New Bucket:
--   Name: portfolio-media
--   Public bucket: ON (so uploaded profile/certificate images load on the site)
