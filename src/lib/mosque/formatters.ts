import type {
  AuditDecision,
  EventCategory,
  TreasuryCategory,
  UserRole,
  VaultCategory,
} from "@/types/amanah";

export const ROLE_LABELS: Record<UserRole, string> = {
  jamaah: "Jamaah",
  takmir: "Takmir",
  bendahara: "Bendahara",
  auditor_syariah: "Pengawas",
};

export const EVENT_CATEGORY_LABELS: Record<EventCategory, string> = {
  kajian: "Kajian",
  jumat: "Jumat",
  sosial: "Sosial",
  remaja: "Remaja",
};

export const TREASURY_CATEGORY_LABELS: Record<TreasuryCategory, string> = {
  infaq_jumat: "Infaq Jumat",
  kotak_amal: "Kotak Amal",
  wakaf_fasilitas: "Wakaf Fasilitas",
  operasional_listrik_air: "Listrik & Air",
  santunan_yatim: "Santunan Yatim",
  pendidikan_tpa: "Pendidikan TPA",
};

export const VAULT_CATEGORY_LABELS: Record<VaultCategory, string> = {
  konsultasi_syariah: "Konsultasi Syariah",
  catatan_infaq_pribadi: "Infaq & Zakat",
  amanah_keluarga: "Amanah Keluarga",
  pengingat_ibadah: "Pengingat Ibadah",
};

const AUDIT_ACTION_LABELS: Record<string, string> = {
  "system:bootstrap_privacy_policy": "Perlindungan privasi diaktifkan",
  "auth:register": "Mendaftar akun baru",
  "auth:register_pseudonymous": "Membuat akun Jamaah baru",
  "auth:register_privileged_denied": "Penolakan daftar peran pengurus dari publik",
  "stewards:manage_roles": "Mengakses daftar peran pengurus",
  "stewards:assign_role": "Mengubah peran pengurus masjid",
  "auth:login": "Masuk ke akun",
  "auth:login_failed": "Percobaan masuk gagal",
  "auth:logout": "Keluar dari akun",
  "events:create": "Menambah agenda masjid",
  "events:delete": "Menghapus agenda masjid",
  "treasury:create": "Mencatat mutasi kas masjid",
  "vault:store_ciphertext": "Menyimpan catatan pribadi terkunci",
  "vault:write_own": "Menyimpan catatan pribadi",
  "vault:delete_ciphertext": "Menghapus catatan pribadi",
  "sovereignty:update_retention": "Mengubah lama simpan data",
  "sovereignty:export_portable_json": "Mengunduh salinan data pribadi",
  "sovereignty:erase": "Menghapus akun permanen",
  "sovereignty:right_to_erasure": "Akun dihapus secara permanen",
  "privacy:tajassus_probe": "Uji pemblokiran data sensitif",
};

export function formatAuditAction(action: string): string {
  return AUDIT_ACTION_LABELS[action] || "Aktivitas akun";
}

export function formatAuditDecision(decision: AuditDecision): string {
  switch (decision) {
    case "ALLOW":
      return "Berhasil";
    case "DENY":
      return "Ditolak";
    case "BLOCK_TAJASSUS":
      return "Diblokir";
    case "ERASE":
      return "Dihapus";
    default:
      return decision;
  }
}

export function formatActorRole(role: string): string {
  if (role === "jamaah") return "Jamaah";
  if (role === "takmir") return "Takmir";
  if (role === "bendahara") return "Bendahara";
  if (role === "auditor_syariah") return "Pengawas";
  if (role === "system") return "Sistem";
  if (role === "guest") return "Pengunjung";
  return "Akun";
}

export function formatActorName(pseudonym: string): string {
  if (pseudonym === "sistem_tapakmasjid") return "Sistem TapakMasjid";
  if (pseudonym === "pengunjung_anonim") return "Pengunjung";
  if (pseudonym === "REDACTED_ERASED_USER") return "Akun Dihapus";
  if (pseudonym === "terbatas_peran") return "Pengguna";
  return pseudonym;
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateId(isoDate: string): string {
  const parts = isoDate.slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return isoDate;
  }
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(dt);
}

export function splitDatePlinth(isoDate: string): { day: string; month: string } {
  const parts = isoDate.slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return { day: "--", month: "---" };
  }
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  const day = String(dt.getDate()).padStart(2, "0");
  const month = new Intl.DateTimeFormat("id-ID", { month: "short" })
    .format(dt)
    .toUpperCase();
  return { day, month };
}

export function formatDateTimeId(isoTimestamp: string): string {
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) {
    return isoTimestamp.slice(0, 16).replace("T", " ");
  }
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(dt);
}
