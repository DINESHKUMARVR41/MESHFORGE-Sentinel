-- Optional public schema for a NEW Supabase project running original procurement demo.
-- Do not run against an existing schema without review. Service-role backend is trusted.
create table if not exists public.agents (
 id uuid primary key default gen_random_uuid(), name text not null unique, role text not null, description text,
 capabilities text[] default '{}', protocol text default 'internal', status text default 'available',
 success_rate numeric default 0, tasks_completed integer default 0, created_at timestamptz default now()
);
create table if not exists public.tasks (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 title text not null, description text not null, category text default 'general', required_capabilities text[] default '{}',
 budget numeric default 0, status text default 'open', created_at timestamptz default now()
);
create table if not exists public.task_assignments (
 id uuid primary key default gen_random_uuid(), task_id uuid not null references public.tasks(id) on delete cascade,
 agent_id uuid not null references public.agents(id), assigned_role text, status text default 'assigned',
 attempts integer default 0, started_at timestamptz, completed_at timestamptz, output jsonb, error_message text,
 created_at timestamptz default now()
);
create table if not exists public.agent_messages (
 id uuid primary key default gen_random_uuid(), task_id uuid not null references public.tasks(id) on delete cascade,
 from_agent_id uuid references public.agents(id), to_agent_id uuid references public.agents(id),
 message_type text not null, content jsonb not null, created_at timestamptz default now()
);
create table if not exists public.recovery_events (
 id uuid primary key default gen_random_uuid(), task_id uuid not null references public.tasks(id) on delete cascade,
 failed_agent_id uuid references public.agents(id), replacement_agent_id uuid references public.agents(id),
 reason text, preserved_work jsonb, status text default 'recovered', created_at timestamptz default now()
);
create index if not exists tasks_owner_idx on public.tasks(owner_id);
create index if not exists assignments_task_idx on public.task_assignments(task_id);
create index if not exists messages_task_idx on public.agent_messages(task_id);
create index if not exists recoveries_task_idx on public.recovery_events(task_id);
-- The original API mediates data access and checks user ownership. Deny direct client access.
alter table public.agents enable row level security;
alter table public.tasks enable row level security;
alter table public.task_assignments enable row level security;
alter table public.agent_messages enable row level security;
alter table public.recovery_events enable row level security;
insert into public.agents(name,role,description,capabilities) values
 ('Supplier Discovery Agent','Supplier Discovery','Supplier research',array['supplier_discovery']),
 ('Price Intelligence Agent','Price Intelligence','Pricing comparison',array['price_analysis']),
 ('Logistics Planner Agent','Logistics','Delivery planning',array['logistics']),
 ('Verification Agent','Verification','Output consistency review',array['verification']),
 ('Recovery Specialist Agent','Recovery','Unfinished assignment fallback',array['supplier_discovery','price_analysis','logistics','verification'])
on conflict(name) do nothing;
