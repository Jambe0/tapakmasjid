import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type {
  AccountPublic,
  AmanahAccount,
  AuditDecision,
  AuditLogEntry,
  E2EEVaultRecord,
  EventCategory,
  MosqueEvent,
  StorageMode,
  TreasuryCategory,
  TreasuryEntry,
  TreasuryEntryType,
  TreasurySummary,
  UserRole,
  VaultCategory,
} from "@/types/amanah";
import {
  AUDIT_GENESIS_HASH,
  computeAuditEntryHash,
  hashPassword,
} from "@/lib/crypto/serverSecurity";

export interface AppendAuditInput {
  actor_pseudonym: string;
  actor_role: string;
  action: string;
  resource: string;
  decision: AuditDecision;
  sharia_basis: string;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface CreateAccountInput {
  pseudonym: string;
  role: UserRole;
  password_hash: string;
  retention_days?: number;
}

export interface CreateEventInput {
  title: string;
  category: EventCategory;
  speaker: string;
  event_date: string;
  event_time: string;
  location: string;
  notes: string;
  created_by_pseudonym: string;
}

export interface CreateTreasuryInput {
  entry_type: TreasuryEntryType;
  category: TreasuryCategory;
  amount_idr: number;
  description: string;
  donor_label: string;
  entry_date: string;
  recorded_by_pseudonym: string;
}

export interface CreateVaultRecordInput {
  owner_id: string;
  category: VaultCategory;
  algorithm: "AES-256-GCM";
  kdf: "PBKDF2-SHA256";
  kdf_iterations: number;
  salt_b64: string;
  iv_b64: string;
  ciphertext_b64: string;
  payload_sha256: string;
}

export interface AmanahRepository {
  readonly mode: StorageMode;
  findAccountByPseudonym(pseudonym: string): Promise<AmanahAccount | null>;
  findAccountById(id: string): Promise<AmanahAccount | null>;
  listAccountsPublic(): Promise<AccountPublic[]>;
  createAccount(input: CreateAccountInput): Promise<AmanahAccount>;
  updateAccountRole(accountId: string, role: UserRole): Promise<AmanahAccount | null>;
  updateRetentionDays(accountId: string, retentionDays: number): Promise<AmanahAccount | null>;
  eraseAccountAndVault(accountId: string): Promise<{ deletedVaultRecords: number }>;

  listEvents(): Promise<MosqueEvent[]>;
  createEvent(input: CreateEventInput): Promise<MosqueEvent>;
  deleteEvent(id: string): Promise<boolean>;

  listTreasuryEntries(): Promise<TreasuryEntry[]>;
  getTreasurySummary(): Promise<TreasurySummary>;
  createTreasuryEntry(input: CreateTreasuryInput): Promise<TreasuryEntry>;

  listVaultRecordsByOwner(ownerId: string): Promise<E2EEVaultRecord[]>;
  createVaultRecord(input: CreateVaultRecordInput): Promise<E2EEVaultRecord>;
  deleteVaultRecord(id: string, ownerId: string): Promise<boolean>;

  listAuditLogs(options?: { actorPseudonym?: string; limit?: number }): Promise<AuditLogEntry[]>;
  appendAuditLog(input: AppendAuditInput): Promise<AuditLogEntry>;
}

export function toPublicAccount(account: AmanahAccount): AccountPublic {
  return {
    id: account.id,
    pseudonym: account.pseudonym,
    role: account.role,
    consent_version: account.consent_version,
    retention_days: account.retention_days,
    created_at: account.created_at,
  };
}

export function computeTreasurySummary(entries: TreasuryEntry[]): TreasurySummary {
  let totalPemasukan = 0;
  let totalPengeluaran = 0;
  for (const item of entries) {
    if (item.entry_type === "pemasukan") {
      totalPemasukan += Number(item.amount_idr);
    } else {
      totalPengeluaran += Number(item.amount_idr);
    }
  }
  return {
    total_pemasukan_idr: totalPemasukan,
    total_pengeluaran_idr: totalPengeluaran,
    saldo_idr: totalPemasukan - totalPengeluaran,
    entry_count: entries.length,
  };
}

function isoDateOffset(daysOffset: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysOffset);
  return dt.toISOString().slice(0, 10);
}

// Local JSON store used when Supabase env vars are not set

interface LocalStoreData {
  accounts: AmanahAccount[];
  events: MosqueEvent[];
  treasury: TreasuryEntry[];
  vault: E2EEVaultRecord[];
  audit_logs: AuditLogEntry[];
}

function getLocalStoreFilePath(): string {
  if (process.env.TAPAKMASJID_SANDBOX_FILE) {
    return process.env.TAPAKMASJID_SANDBOX_FILE;
  }
  if (process.env.VERCEL) {
    return path.join(os.tmpdir(), "tapakmasjid-sandbox-store.json");
  }
  return path.join(process.cwd(), ".tapakmasjid-local", "store.json");
}

function buildSeedStore(): LocalStoreData {
  const now = new Date().toISOString();
  const demoPasswordHash = hashPassword("Amanah2026!");

  const accounts: AmanahAccount[] = [
    {
      id: "11111111-1111-4111-8111-111111111101",
      pseudonym: "jamaah_demo",
      role: "jamaah",
      password_hash: demoPasswordHash,
      consent_version: "amanah-v1.0",
      retention_days: 365,
      created_at: now,
      erased_at: null,
    },
    {
      id: "11111111-1111-4111-8111-111111111102",
      pseudonym: "takmir_amanah",
      role: "takmir",
      password_hash: demoPasswordHash,
      consent_version: "amanah-v1.0",
      retention_days: 365,
      created_at: now,
      erased_at: null,
    },
    {
      id: "11111111-1111-4111-8111-111111111103",
      pseudonym: "bendahara_amanah",
      role: "bendahara",
      password_hash: demoPasswordHash,
      consent_version: "amanah-v1.0",
      retention_days: 365,
      created_at: now,
      erased_at: null,
    },
    {
      id: "11111111-1111-4111-8111-111111111104",
      pseudonym: "auditor_amanah",
      role: "auditor_syariah",
      password_hash: demoPasswordHash,
      consent_version: "amanah-v1.0",
      retention_days: 365,
      created_at: now,
      erased_at: null,
    },
  ];

  const events: MosqueEvent[] = [
    {
      id: "22222222-2222-4222-8222-222222222201",
      title: "Tadabbur Surah Luqman: Etika Komunikasi Keluarga",
      category: "kajian",
      speaker: "Ust. Deden Miftahudin, M.Pd.I.",
      event_date: isoDateOffset(2),
      event_time: "18:20 WIB",
      location: "Ruang Shalat Utama Masjid Darussalam",
      notes: "Terbuka untuk warga sekitar tanpa absensi data pribadi. Ringkasan cetak tersedia di rak serambi.",
      created_by_pseudonym: "takmir_amanah",
      created_at: now,
    },
    {
      id: "22222222-2222-4222-8222-222222222202",
      title: "Khutbah Jumat: Tanggung Jawab Menjaga Titipan di Era Gawai",
      category: "jumat",
      speaker: "K.H. Cecep Burhanudin",
      event_date: isoDateOffset(4),
      event_time: "11:50 WIB",
      location: "Mimbar Utama Lantai 1",
      notes: "Jadwal imam dan khatib tetap bidang ibadah DKM Darussalam.",
      created_by_pseudonym: "takmir_amanah",
      created_at: now,
    },
    {
      id: "22222222-2222-4222-8222-222222222203",
      title: "Kelas Tahsin & Baca Kitab Dasar Remaja Masjid",
      category: "remaja",
      speaker: "Kang Hilman Pratama",
      event_date: isoDateOffset(5),
      event_time: "16:00 WIB",
      location: "Ruang Belajar Lantai 2",
      notes: "Membawa mushaf masing-masing. Cukup menyebutkan nama panggilan saat hadir.",
      created_by_pseudonym: "takmir_amanah",
      created_at: now,
    },
    {
      id: "22222222-2222-4222-8222-222222222204",
      title: "Bakti Bersih Karpet & Perbaikan Keran Wudhu Serambi Utara",
      category: "sosial",
      speaker: "Bidang Sarana & Prasarana DKM",
      event_date: isoDateOffset(7),
      event_time: "07:30 WIB",
      location: "Area Wudhu & Serambi Utara",
      notes: "Kerja bakti rutin pengurus dan warga tanpa dokumentasi wajah peserta.",
      created_by_pseudonym: "takmir_amanah",
      created_at: now,
    },
  ];

  const treasury: TreasuryEntry[] = [
    {
      id: "33333333-3333-4333-8333-333333333301",
      entry_type: "pemasukan",
      category: "infaq_jumat",
      amount_idr: 3640000,
      description: "Hitung ulang tromol infaq Jumat pekan pertama",
      donor_label: "Hamba Allah (Anonim)",
      entry_date: isoDateOffset(-4),
      recorded_by_pseudonym: "bendahara_amanah",
      created_at: now,
    },
    {
      id: "33333333-3333-4333-8333-333333333302",
      entry_type: "pemasukan",
      category: "wakaf_fasilitas",
      amount_idr: 2250000,
      description: "Titipan wakaf perbaikan kipas angin & pengeras suara",
      donor_label: "Jamaah Pengajian Subuh (Anonim)",
      entry_date: isoDateOffset(-2),
      recorded_by_pseudonym: "bendahara_amanah",
      created_at: now,
    },
    {
      id: "33333333-3333-4333-8333-333333333303",
      entry_type: "pengeluaran",
      category: "operasional_listrik_air",
      amount_idr: 865000,
      description: "Token listrik bulanan dan perawatan pompa air wudhu",
      donor_label: "Kas Masjid",
      entry_date: isoDateOffset(-2),
      recorded_by_pseudonym: "bendahara_amanah",
      created_at: now,
    },
    {
      id: "33333333-3333-4333-8333-333333333304",
      entry_type: "pengeluaran",
      category: "pendidikan_tpa",
      amount_idr: 950000,
      description: "Pengadaan buku Iqra, spidol papan tulis, dan konsumsi santri TPA",
      donor_label: "Kas Masjid",
      entry_date: isoDateOffset(-1),
      recorded_by_pseudonym: "bendahara_amanah",
      created_at: now,
    },
    {
      id: "33333333-3333-4333-8333-333333333305",
      entry_type: "pengeluaran",
      category: "santunan_yatim",
      amount_idr: 1650000,
      description: "Bantuan perlengkapan sekolah 6 anak yatim RW 04 (tanpa publikasi nama)",
      donor_label: "Kas Masjid",
      entry_date: isoDateOffset(0),
      recorded_by_pseudonym: "bendahara_amanah",
      created_at: now,
    },
  ];

  const genesisBase: Omit<AuditLogEntry, "entry_hash"> = {
    seq: 1,
    id: "44444444-4444-4444-8444-444444444401",
    created_at: now,
    actor_pseudonym: "sistem_tapakmasjid",
    actor_role: "system",
    action: "system:bootstrap_privacy_policy",
    resource: "policy_engine",
    decision: "ALLOW",
    sharia_basis: "QS. An-Nisa [4]: 58 & QS. Al-Hujurat [49]: 12",
    metadata: {
      anti_tajassus_enabled: true,
      e2ee_algorithm: "AES-256-GCM",
      kdf_iterations: 210000,
    },
    prev_hash: AUDIT_GENESIS_HASH,
  };

  const auditLogs: AuditLogEntry[] = [
    {
      ...genesisBase,
      entry_hash: computeAuditEntryHash(genesisBase),
    },
  ];

  return {
    accounts,
    events,
    treasury,
    vault: [],
    audit_logs: auditLogs,
  };
}

class LocalJsonAmanahRepository implements AmanahRepository {
  public readonly mode: StorageMode = "local_sandbox";

  private readStore(): LocalStoreData {
    const filePath = getLocalStoreFilePath();
    if (!fs.existsSync(filePath)) {
      const seeded = buildSeedStore();
      this.writeStore(seeded);
      return seeded;
    }
    try {
      const raw = fs.readFileSync(filePath, "utf8");
      return JSON.parse(raw) as LocalStoreData;
    } catch {
      const seeded = buildSeedStore();
      this.writeStore(seeded);
      return seeded;
    }
  }

  private writeStore(data: LocalStoreData): void {
    const filePath = getLocalStoreFilePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
  }

  async findAccountByPseudonym(pseudonym: string): Promise<AmanahAccount | null> {
    const store = this.readStore();
    const target = pseudonym.trim().toLowerCase();
    return (
      store.accounts.find(
        (acc) => acc.pseudonym.toLowerCase() === target && acc.erased_at === null
      ) ?? null
    );
  }

  async findAccountById(id: string): Promise<AmanahAccount | null> {
    const store = this.readStore();
    return store.accounts.find((acc) => acc.id === id && acc.erased_at === null) ?? null;
  }

  async listAccountsPublic(): Promise<AccountPublic[]> {
    const store = this.readStore();
    return store.accounts
      .filter((acc) => acc.erased_at === null)
      .sort((a, b) => a.pseudonym.localeCompare(b.pseudonym))
      .map(toPublicAccount);
  }

  async createAccount(input: CreateAccountInput): Promise<AmanahAccount> {
    const store = this.readStore();
    const exists = store.accounts.some(
      (acc) => acc.pseudonym.toLowerCase() === input.pseudonym.trim().toLowerCase()
    );
    if (exists) {
      throw new Error("Nama samaran sudah digunakan. Pilih pseudonim lain.");
    }
    const created: AmanahAccount = {
      id: crypto.randomUUID(),
      pseudonym: input.pseudonym.trim(),
      role: input.role,
      password_hash: input.password_hash,
      consent_version: "amanah-v1.0",
      retention_days: input.retention_days ?? 365,
      created_at: new Date().toISOString(),
      erased_at: null,
    };
    store.accounts.push(created);
    this.writeStore(store);
    return created;
  }

  async updateAccountRole(accountId: string, role: UserRole): Promise<AmanahAccount | null> {
    const store = this.readStore();
    const account = store.accounts.find((acc) => acc.id === accountId && acc.erased_at === null);
    if (!account) {
      return null;
    }
    account.role = role;
    this.writeStore(store);
    return account;
  }

  async updateRetentionDays(
    accountId: string,
    retentionDays: number
  ): Promise<AmanahAccount | null> {
    const store = this.readStore();
    const account = store.accounts.find((acc) => acc.id === accountId && acc.erased_at === null);
    if (!account) {
      return null;
    }
    account.retention_days = retentionDays;
    this.writeStore(store);
    return account;
  }

  async eraseAccountAndVault(accountId: string): Promise<{ deletedVaultRecords: number }> {
    const store = this.readStore();
    const beforeVault = store.vault.length;
    // Wipe key material before dropping entries from local JSON
    for (const item of store.vault) {
      if (item.owner_id === accountId) {
        item.ciphertext_b64 = "";
        item.salt_b64 = "";
        item.iv_b64 = "";
      }
    }
    store.vault = store.vault.filter((item) => item.owner_id !== accountId);
    const deletedVaultRecords = beforeVault - store.vault.length;
    store.accounts = store.accounts.filter((acc) => acc.id !== accountId);
    this.writeStore(store);
    return { deletedVaultRecords };
  }

  async listEvents(): Promise<MosqueEvent[]> {
    const store = this.readStore();
    return [...store.events].sort((a, b) => a.event_date.localeCompare(b.event_date));
  }

  async createEvent(input: CreateEventInput): Promise<MosqueEvent> {
    const store = this.readStore();
    const created: MosqueEvent = {
      id: crypto.randomUUID(),
      ...input,
      created_at: new Date().toISOString(),
    };
    store.events.push(created);
    this.writeStore(store);
    return created;
  }

  async deleteEvent(id: string): Promise<boolean> {
    const store = this.readStore();
    const before = store.events.length;
    store.events = store.events.filter((ev) => ev.id !== id);
    if (store.events.length === before) {
      return false;
    }
    this.writeStore(store);
    return true;
  }

  async listTreasuryEntries(): Promise<TreasuryEntry[]> {
    const store = this.readStore();
    return [...store.treasury].sort((a, b) => b.entry_date.localeCompare(a.entry_date));
  }

  async getTreasurySummary(): Promise<TreasurySummary> {
    const entries = await this.listTreasuryEntries();
    return computeTreasurySummary(entries);
  }

  async createTreasuryEntry(input: CreateTreasuryInput): Promise<TreasuryEntry> {
    const store = this.readStore();
    const created: TreasuryEntry = {
      id: crypto.randomUUID(),
      ...input,
      created_at: new Date().toISOString(),
    };
    store.treasury.unshift(created);
    this.writeStore(store);
    return created;
  }

  async listVaultRecordsByOwner(ownerId: string): Promise<E2EEVaultRecord[]> {
    const store = this.readStore();
    return store.vault
      .filter((item) => item.owner_id === ownerId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async createVaultRecord(input: CreateVaultRecordInput): Promise<E2EEVaultRecord> {
    const store = this.readStore();
    const created: E2EEVaultRecord = {
      id: crypto.randomUUID(),
      ...input,
      created_at: new Date().toISOString(),
    };
    store.vault.unshift(created);
    this.writeStore(store);
    return created;
  }

  async deleteVaultRecord(id: string, ownerId: string): Promise<boolean> {
    const store = this.readStore();
    const before = store.vault.length;
    store.vault = store.vault.filter((item) => !(item.id === id && item.owner_id === ownerId));
    if (store.vault.length === before) {
      return false;
    }
    this.writeStore(store);
    return true;
  }

  async listAuditLogs(options?: {
    actorPseudonym?: string;
    limit?: number;
  }): Promise<AuditLogEntry[]> {
    const store = this.readStore();
    let logs = [...store.audit_logs].sort((a, b) => b.seq - a.seq);
    if (options?.actorPseudonym) {
      const target = options.actorPseudonym.toLowerCase();
      logs = logs.filter((entry) => entry.actor_pseudonym.toLowerCase() === target);
    }
    if (options?.limit && options.limit > 0) {
      logs = logs.slice(0, options.limit);
    }
    return logs;
  }

  async appendAuditLog(input: AppendAuditInput): Promise<AuditLogEntry> {
    const store = this.readStore();
    const sorted = [...store.audit_logs].sort((a, b) => a.seq - b.seq);
    const last = sorted[sorted.length - 1];
    const nextSeq = last ? last.seq + 1 : 1;
    const prevHash = last ? last.entry_hash : AUDIT_GENESIS_HASH;

    const base: Omit<AuditLogEntry, "entry_hash"> = {
      seq: nextSeq,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      actor_pseudonym: input.actor_pseudonym,
      actor_role: input.actor_role,
      action: input.action,
      resource: input.resource,
      decision: input.decision,
      sharia_basis: input.sharia_basis,
      metadata: input.metadata ?? {},
      prev_hash: prevHash,
    };

    const entry: AuditLogEntry = {
      ...base,
      entry_hash: computeAuditEntryHash(base),
    };

    store.audit_logs.push(entry);
    this.writeStore(store);
    return entry;
  }
}

// Supabase PostgreSQL repository

class SupabaseAmanahRepository implements AmanahRepository {
  public readonly mode: StorageMode = "supabase";
  private readonly client: SupabaseClient;

  constructor(url: string, key: string) {
    this.client = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  async findAccountByPseudonym(pseudonym: string): Promise<AmanahAccount | null> {
    const { data, error } = await this.client
      .from("amanah_accounts")
      .select("*")
      .ilike("pseudonym", pseudonym.trim())
      .is("erased_at", null)
      .maybeSingle();

    if (error) throw new Error(`Supabase error (findAccountByPseudonym): ${error.message}`);
    return (data as AmanahAccount | null) ?? null;
  }

  async findAccountById(id: string): Promise<AmanahAccount | null> {
    const { data, error } = await this.client
      .from("amanah_accounts")
      .select("*")
      .eq("id", id)
      .is("erased_at", null)
      .maybeSingle();

    if (error) throw new Error(`Supabase error (findAccountById): ${error.message}`);
    return (data as AmanahAccount | null) ?? null;
  }

  async listAccountsPublic(): Promise<AccountPublic[]> {
    const { data, error } = await this.client
      .from("amanah_accounts")
      .select("id, pseudonym, role, consent_version, retention_days, created_at")
      .is("erased_at", null)
      .order("pseudonym", { ascending: true });

    if (error) throw new Error(`Supabase error (listAccountsPublic): ${error.message}`);
    return (data as AccountPublic[]) ?? [];
  }

  async createAccount(input: CreateAccountInput): Promise<AmanahAccount> {
    const { data, error } = await this.client
      .from("amanah_accounts")
      .insert({
        pseudonym: input.pseudonym.trim(),
        role: input.role,
        password_hash: input.password_hash,
        consent_version: "amanah-v1.0",
        retention_days: input.retention_days ?? 365,
      })
      .select("*")
      .single();

    if (error) {
      if (error.code === "23505") {
        throw new Error("Nama samaran sudah digunakan. Pilih pseudonim lain.");
      }
      throw new Error(`Supabase error (createAccount): ${error.message}`);
    }
    return data as AmanahAccount;
  }

  async updateAccountRole(accountId: string, role: UserRole): Promise<AmanahAccount | null> {
    const { data, error } = await this.client
      .from("amanah_accounts")
      .update({ role })
      .eq("id", accountId)
      .is("erased_at", null)
      .select("*")
      .maybeSingle();

    if (error) throw new Error(`Supabase error (updateAccountRole): ${error.message}`);
    return (data as AmanahAccount | null) ?? null;
  }

  async updateRetentionDays(
    accountId: string,
    retentionDays: number
  ): Promise<AmanahAccount | null> {
    const { data, error } = await this.client
      .from("amanah_accounts")
      .update({ retention_days: retentionDays })
      .eq("id", accountId)
      .is("erased_at", null)
      .select("*")
      .maybeSingle();

    if (error) throw new Error(`Supabase error (updateRetentionDays): ${error.message}`);
    return (data as AmanahAccount | null) ?? null;
  }

  async eraseAccountAndVault(accountId: string): Promise<{ deletedVaultRecords: number }> {
    const { data: vaultRows, error: vaultReadError } = await this.client
      .from("e2ee_vault_records")
      .select("id")
      .eq("owner_id", accountId);

    if (vaultReadError) {
      throw new Error(`Supabase error (erase vault read): ${vaultReadError.message}`);
    }

    const deletedVaultRecords = vaultRows?.length ?? 0;

    // Cascade delete on amanah_accounts removes owned vault rows
    const { error: deleteError } = await this.client
      .from("amanah_accounts")
      .delete()
      .eq("id", accountId);

    if (deleteError) {
      throw new Error(`Supabase error (eraseAccountAndVault): ${deleteError.message}`);
    }

    return { deletedVaultRecords };
  }

  async listEvents(): Promise<MosqueEvent[]> {
    const { data, error } = await this.client
      .from("mosque_events")
      .select("*")
      .order("event_date", { ascending: true });

    if (error) throw new Error(`Supabase error (listEvents): ${error.message}`);
    return (data as MosqueEvent[]) ?? [];
  }

  async createEvent(input: CreateEventInput): Promise<MosqueEvent> {
    const { data, error } = await this.client
      .from("mosque_events")
      .insert(input)
      .select("*")
      .single();

    if (error) throw new Error(`Supabase error (createEvent): ${error.message}`);
    return data as MosqueEvent;
  }

  async deleteEvent(id: string): Promise<boolean> {
    const { data, error } = await this.client
      .from("mosque_events")
      .delete()
      .eq("id", id)
      .select("id");

    if (error) throw new Error(`Supabase error (deleteEvent): ${error.message}`);
    return (data?.length ?? 0) > 0;
  }

  async listTreasuryEntries(): Promise<TreasuryEntry[]> {
    const { data, error } = await this.client
      .from("treasury_entries")
      .select("*")
      .order("entry_date", { ascending: false });

    if (error) throw new Error(`Supabase error (listTreasuryEntries): ${error.message}`);
    return ((data as TreasuryEntry[]) ?? []).map((row) => ({
      ...row,
      amount_idr: Number(row.amount_idr),
    }));
  }

  async getTreasurySummary(): Promise<TreasurySummary> {
    const entries = await this.listTreasuryEntries();
    return computeTreasurySummary(entries);
  }

  async createTreasuryEntry(input: CreateTreasuryInput): Promise<TreasuryEntry> {
    const { data, error } = await this.client
      .from("treasury_entries")
      .insert(input)
      .select("*")
      .single();

    if (error) throw new Error(`Supabase error (createTreasuryEntry): ${error.message}`);
    const row = data as TreasuryEntry;
    return { ...row, amount_idr: Number(row.amount_idr) };
  }

  async listVaultRecordsByOwner(ownerId: string): Promise<E2EEVaultRecord[]> {
    const { data, error } = await this.client
      .from("e2ee_vault_records")
      .select("*")
      .eq("owner_id", ownerId)
      .order("created_at", { ascending: false });

    if (error) throw new Error(`Supabase error (listVaultRecordsByOwner): ${error.message}`);
    return (data as E2EEVaultRecord[]) ?? [];
  }

  async createVaultRecord(input: CreateVaultRecordInput): Promise<E2EEVaultRecord> {
    const { data, error } = await this.client
      .from("e2ee_vault_records")
      .insert(input)
      .select("*")
      .single();

    if (error) throw new Error(`Supabase error (createVaultRecord): ${error.message}`);
    return data as E2EEVaultRecord;
  }

  async deleteVaultRecord(id: string, ownerId: string): Promise<boolean> {
    const { data, error } = await this.client
      .from("e2ee_vault_records")
      .delete()
      .eq("id", id)
      .eq("owner_id", ownerId)
      .select("id");

    if (error) throw new Error(`Supabase error (deleteVaultRecord): ${error.message}`);
    return (data?.length ?? 0) > 0;
  }

  async listAuditLogs(options?: {
    actorPseudonym?: string;
    limit?: number;
  }): Promise<AuditLogEntry[]> {
    let query = this.client
      .from("sharia_audit_logs")
      .select("*")
      .order("seq", { ascending: false });

    if (options?.actorPseudonym) {
      query = query.ilike("actor_pseudonym", options.actorPseudonym);
    }
    if (options?.limit && options.limit > 0) {
      query = query.limit(options.limit);
    }

    const { data, error } = await query;
    if (error) throw new Error(`Supabase error (listAuditLogs): ${error.message}`);
    return ((data as AuditLogEntry[]) ?? []).map((row) => ({
      ...row,
      seq: Number(row.seq),
    }));
  }

  async appendAuditLog(input: AppendAuditInput): Promise<AuditLogEntry> {
    const { data: latestRows, error: latestError } = await this.client
      .from("sharia_audit_logs")
      .select("seq, entry_hash")
      .order("seq", { ascending: false })
      .limit(1);

    if (latestError) {
      throw new Error(`Supabase error (appendAuditLog read): ${latestError.message}`);
    }

    const last = latestRows?.[0] as { seq: number; entry_hash: string } | undefined;
    const nextSeq = last ? Number(last.seq) + 1 : 1;
    const prevHash = last ? last.entry_hash : AUDIT_GENESIS_HASH;
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const metadata = input.metadata ?? {};

    const entryHash = computeAuditEntryHash({
      seq: nextSeq,
      id,
      created_at: createdAt,
      actor_pseudonym: input.actor_pseudonym,
      actor_role: input.actor_role,
      action: input.action,
      resource: input.resource,
      decision: input.decision,
      sharia_basis: input.sharia_basis,
      metadata,
      prev_hash: prevHash,
    });

    const { data, error } = await this.client
      .from("sharia_audit_logs")
      .insert({
        seq: nextSeq,
        id,
        created_at: createdAt,
        actor_pseudonym: input.actor_pseudonym,
        actor_role: input.actor_role,
        action: input.action,
        resource: input.resource,
        decision: input.decision,
        sharia_basis: input.sharia_basis,
        metadata,
        prev_hash: prevHash,
        entry_hash: entryHash,
      })
      .select("*")
      .single();

    if (error) throw new Error(`Supabase error (appendAuditLog insert): ${error.message}`);
    const row = data as AuditLogEntry;
    return { ...row, seq: Number(row.seq) };
  }
}

let cachedRepository: AmanahRepository | null = null;

export function getRepository(): AmanahRepository {
  if (cachedRepository) {
    return cachedRepository;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (supabaseUrl && supabaseKey) {
    cachedRepository = new SupabaseAmanahRepository(supabaseUrl, supabaseKey);
  } else {
    cachedRepository = new LocalJsonAmanahRepository();
  }

  return cachedRepository;
}

export function resetRepositoryInstance(): void {
  cachedRepository = null;
}
