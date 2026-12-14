-- TapakMasjid schema for Supabase PostgreSQL with RLS

create extension if not exists "pgcrypto";

-- Pseudonymous accounts (no NIK, phone, address, or GPS columns)
create table if not exists public.amanah_accounts (
  id uuid primary key default gen_random_uuid(),
  pseudonym text not null unique check (char_length(pseudonym) between 3 and 32),
  role text not null check (role in ('jamaah', 'takmir', 'bendahara', 'auditor_syariah')),
  password_hash text not null,
  consent_version text not null default 'amanah-v1.0',
  retention_days integer not null default 365 check (retention_days between 30 and 1825),
  created_at timestamptz not null default now(),
  erased_at timestamptz
);

-- Public mosque events (managed by takmir)
create table if not exists public.mosque_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 140),
  category text not null check (category in ('kajian', 'jumat', 'sosial', 'remaja')),
  speaker text not null check (char_length(speaker) between 2 and 100),
  event_date date not null,
  event_time text not null check (char_length(event_time) between 4 and 20),
  location text not null check (char_length(location) between 2 and 120),
  notes text not null default '',
  created_by_pseudonym text not null,
  created_at timestamptz not null default now()
);

-- Public anonymous treasury ledger (managed by bendahara)
create table if not exists public.treasury_entries (
  id uuid primary key default gen_random_uuid(),
  entry_type text not null check (entry_type in ('pemasukan', 'pengeluaran')),
  category text not null check (category in (
    'infaq_jumat',
    'kotak_amal',
    'wakaf_fasilitas',
    'operasional_listrik_air',
    'santunan_yatim',
    'pendidikan_tpa'
  )),
  amount_idr bigint not null check (amount_idr > 0),
  description text not null check (char_length(description) between 3 and 220),
  donor_label text not null default 'Hamba Allah (Anonim)',
  entry_date date not null,
  recorded_by_pseudonym text not null,
  created_at timestamptz not null default now()
);

-- Client-encrypted personal notes (ciphertext only)
create table if not exists public.e2ee_vault_records (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.amanah_accounts(id) on delete cascade,
  category text not null check (category in (
    'konsultasi_syariah',
    'catatan_infaq_pribadi',
    'amanah_keluarga',
    'pengingat_ibadah'
  )),
  algorithm text not null default 'AES-256-GCM' check (algorithm = 'AES-256-GCM'),
  kdf text not null default 'PBKDF2-SHA256' check (kdf = 'PBKDF2-SHA256'),
  kdf_iterations integer not null check (kdf_iterations >= 100000),
  salt_b64 text not null,
  iv_b64 text not null,
  ciphertext_b64 text not null,
  payload_sha256 text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_e2ee_vault_owner_created
  on public.e2ee_vault_records (owner_id, created_at desc);

-- Append-only hash-chained audit logs
create table if not exists public.sharia_audit_logs (
  seq bigserial primary key,
  id uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor_pseudonym text not null,
  actor_role text not null,
  action text not null,
  resource text not null,
  decision text not null check (decision in ('ALLOW', 'DENY', 'BLOCK_TAJASSUS', 'ERASE')),
  sharia_basis text not null,
  metadata jsonb not null default '{}'::jsonb,
  prev_hash text not null,
  entry_hash text not null
);

create index if not exists idx_audit_logs_actor
  on public.sharia_audit_logs (actor_pseudonym, seq desc);

-- Block UPDATE and DELETE on audit logs
create or replace function public.prevent_audit_log_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Pelanggaran integritas audit (Al-Shidq): sharia_audit_logs bersifat append-only.';
end;
$$;

drop trigger if exists trg_audit_no_update on public.sharia_audit_logs;
create trigger trg_audit_no_update
  before update on public.sharia_audit_logs
  for each row execute function public.prevent_audit_log_mutation();

drop trigger if exists trg_audit_no_delete on public.sharia_audit_logs;
create trigger trg_audit_no_delete
  before delete on public.sharia_audit_logs
  for each row execute function public.prevent_audit_log_mutation();

-- Row Level Security
alter table public.amanah_accounts enable row level security;
alter table public.mosque_events enable row level security;
alter table public.treasury_entries enable row level security;
alter table public.e2ee_vault_records enable row level security;
alter table public.sharia_audit_logs enable row level security;

drop policy if exists "public_read_mosque_events" on public.mosque_events;
create policy "public_read_mosque_events"
  on public.mosque_events
  for select
  using (true);

drop policy if exists "public_read_treasury_entries" on public.treasury_entries;
create policy "public_read_treasury_entries"
  on public.treasury_entries
  for select
  using (true);

-- Sensitive tables are only accessed server-side via Next.js route handlers (service_role)
drop policy if exists "deny_anon_accounts" on public.amanah_accounts;
create policy "deny_anon_accounts"
  on public.amanah_accounts
  for all
  using (false)
  with check (false);

drop policy if exists "deny_anon_vault" on public.e2ee_vault_records;
create policy "deny_anon_vault"
  on public.e2ee_vault_records
  for all
  using (false)
  with check (false);

drop policy if exists "deny_anon_audit_logs" on public.sharia_audit_logs;
create policy "deny_anon_audit_logs"
  on public.sharia_audit_logs
  for all
  using (false)
  with check (false);
