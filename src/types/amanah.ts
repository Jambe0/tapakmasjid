export type UserRole = "jamaah" | "takmir" | "bendahara" | "auditor_syariah";

export type StorageMode = "supabase" | "local_sandbox";

export type EventCategory = "kajian" | "jumat" | "sosial" | "remaja";

export type TreasuryEntryType = "pemasukan" | "pengeluaran";

export type TreasuryCategory =
  | "infaq_jumat"
  | "kotak_amal"
  | "wakaf_fasilitas"
  | "operasional_listrik_air"
  | "santunan_yatim"
  | "pendidikan_tpa";

export type VaultCategory =
  | "konsultasi_syariah"
  | "catatan_infaq_pribadi"
  | "amanah_keluarga"
  | "pengingat_ibadah";

export type AuditDecision = "ALLOW" | "DENY" | "BLOCK_TAJASSUS" | "ERASE";

export interface AmanahAccount {
  id: string;
  pseudonym: string;
  role: UserRole;
  password_hash: string;
  consent_version: string;
  retention_days: number;
  created_at: string;
  erased_at: string | null;
}

export interface AccountPublic {
  id: string;
  pseudonym: string;
  role: UserRole;
  consent_version: string;
  retention_days: number;
  created_at: string;
}

export interface MosqueEvent {
  id: string;
  title: string;
  category: EventCategory;
  speaker: string;
  event_date: string;
  event_time: string;
  location: string;
  notes: string;
  created_by_pseudonym: string;
  created_at: string;
}

export interface TreasuryEntry {
  id: string;
  entry_type: TreasuryEntryType;
  category: TreasuryCategory;
  amount_idr: number;
  description: string;
  donor_label: string;
  entry_date: string;
  recorded_by_pseudonym: string;
  created_at: string;
}

export interface TreasurySummary {
  total_pemasukan_idr: number;
  total_pengeluaran_idr: number;
  saldo_idr: number;
  entry_count: number;
}

export interface E2EEVaultRecord {
  id: string;
  owner_id: string;
  category: VaultCategory;
  algorithm: "AES-256-GCM";
  kdf: "PBKDF2-SHA256";
  kdf_iterations: number;
  salt_b64: string;
  iv_b64: string;
  ciphertext_b64: string;
  payload_sha256: string;
  created_at: string;
}

export interface DecryptedVaultPayload {
  title: string;
  body: string;
  createdClientAt: string;
}

export interface AuditLogEntry {
  seq: number;
  id: string;
  created_at: string;
  actor_pseudonym: string;
  actor_role: string;
  action: string;
  resource: string;
  decision: AuditDecision;
  sharia_basis: string;
  metadata: Record<string, string | number | boolean | null>;
  prev_hash: string;
  entry_hash: string;
}

export interface AuditChainVerification {
  valid: boolean;
  checked_entries: number;
  broken_at_seq: number | null;
  reason: string;
  verified_at: string;
}

export interface PrayerTimesResult {
  city: string;
  province: string;
  date: string;
  method: string;
  privacy_note: string;
  times: {
    subuh: string;
    terbit: string;
    dzuhur: string;
    ashar: string;
    maghrib: string;
    isya: string;
  };
}

export interface TajassusScanResult {
  violated: boolean;
  blocked_fields: string[];
  sharia_basis: string;
  explanation: string;
}

export interface RbacDecision {
  allowed: boolean;
  role: UserRole;
  action: string;
  sharia_basis: string;
  maqashid: string;
  reason: string;
}

export interface SovereigntyAccessReport {
  storage_mode: StorageMode;
  account: AccountPublic;
  data_classification: {
    pii_collected: string[];
    forbidden_fields_not_collected: string[];
    vault_encryption: string;
    sharia_foundation: string;
  };
  vault_summary: {
    record_count: number;
    zero_knowledge_guarantee: boolean;
    records_metadata: Array<{
      id: string;
      category: VaultCategory;
      algorithm: string;
      kdf: string;
      kdf_iterations: number;
      ciphertext_bytes: number;
      payload_sha256: string;
      created_at: string;
    }>;
  };
  recent_personal_audit: AuditLogEntry[];
}
