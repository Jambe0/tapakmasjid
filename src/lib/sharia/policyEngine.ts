import type { RbacDecision, TajassusScanResult, UserRole } from "@/types/amanah";

export interface ShariaReference {
  code: string;
  principle: string;
  source: string;
  maqashid: string;
  technical_enforcement: string;
}

export const SHARIA_REFERENCES: readonly ShariaReference[] = [
  {
    code: "AMANAH_DATA",
    principle: "Amanah Pengelolaan Data",
    source: "QS. An-Nisa [4]: 58",
    maqashid: "Hifz al-Nafs & Hifz al-Irdh",
    technical_enforcement:
      "RBAC least-privilege, retensi terbatas, serta hak akses, ekspor portabel, dan hapus permanen bagi pemilik data.",
  },
  {
    code: "ANTI_TAJASSUS",
    principle: "Larangan Memata-matai (Tajassus)",
    source: "QS. Al-Hujurat [49]: 12",
    maqashid: "Hifz al-Irdh (Perlindungan Kehormatan)",
    technical_enforcement:
      "Penolakan otomatis HTTP 422 pada bidang pelacakan (NIK, GPS, IMEI, MAC, alamat rumah, fingerprint) serta header Permissions-Policy geolocation=().",
  },
  {
    code: "SEDEKAH_ANONIM",
    principle: "Keutamaan Infaq Tersembunyi",
    source: "QS. Al-Baqarah [2]: 271; HR. Bukhari no. 660 & Muslim no. 1031",
    maqashid: "Hifz al-Mal & Hifz al-Irdh",
    technical_enforcement:
      "Buku kas masjid mencatat pemasukan dan pengeluaran secara agregat anonim tanpa memaksa pencatatan identitas pribadi donatur.",
  },
  {
    code: "HURMAT_PRIVASI",
    principle: "Kerahasiaan & Perlindungan Martabat",
    source: "HR. Muslim no. 2564; Kaidah Fikih: La dharara wa la dhirara (HR. Ibn Majah no. 2340)",
    maqashid: "Hifz al-Nafs & Hifz al-Irdh",
    technical_enforcement:
      "Enkripsi End-to-End (PBKDF2-SHA256 210.000 iterasi + AES-256-GCM) di sisi klien sehingga server maupun DBA tidak dapat membaca isi catatan jamaah.",
  },
  {
    code: "AL_SHIDQ_AUDIT",
    principle: "Kejujuran & Akuntabilitas Audit",
    source: "QS. At-Taubah [9]: 119; Prinsip Al-Shidq",
    maqashid: "Hifz al-Din & Hifz al-Mal",
    technical_enforcement:
      "Log audit append-only berantai hash SHA-256/HMAC yang dapat diverifikasi integritasnya kapan saja oleh Auditor Syariah.",
  },
] as const;

export const FORBIDDEN_TAJASSUS_KEYS = new Set<string>([
  "nik",
  "ktp",
  "no_ktp",
  "nomor_ktp",
  "kk",
  "kartu_keluarga",
  "gps",
  "geolocation",
  "latitude",
  "longitude",
  "lat",
  "lng",
  "coords",
  "imei",
  "imsi",
  "mac",
  "mac_address",
  "ip",
  "ip_address",
  "device_fingerprint",
  "browser_fingerprint",
  "fingerprint",
  "tracking_id",
  "advertising_id",
  "ga_client_id",
  "fbclid",
  "gclid",
  "biometric",
  "face_embedding",
  "phone_contacts",
  "contact_list",
  "home_address",
  "alamat_rumah",
  "alamat_lengkap",
  "phone_number",
  "nomor_hp",
  "no_hp",
  "whatsapp",
  "whatsapp_number",
  "bank_account",
  "nomor_rekening",
  "card_number",
]);

function normalizeKey(rawKey: string): string {
  return rawKey
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

export function detectTajassusViolation(
  payload: unknown,
  options?: { inspectStringsForNik?: boolean }
): TajassusScanResult {
  const blocked = new Set<string>();

  function walk(node: unknown, pathPrefix: string): void {
    if (node === null || node === undefined) {
      return;
    }
    if (Array.isArray(node)) {
      node.forEach((item, index) => walk(item, `${pathPrefix}[${index}]`));
      return;
    }
    if (typeof node === "object") {
      for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
        const normalized = normalizeKey(key);
        const fieldPath = pathPrefix ? `${pathPrefix}.${key}` : key;
        if (FORBIDDEN_TAJASSUS_KEYS.has(normalized)) {
          blocked.add(fieldPath);
        }
        walk(value, fieldPath);
      }
      return;
    }
    if (options?.inspectStringsForNik && typeof node === "string") {
      // 16-digit Indonesian NIK pattern
      if (/\b\d{16}\b/.test(node)) {
        blocked.add(`${pathPrefix || "teks"} (pola_16_digit_mirip_NIK)`);
      }
    }
  }

  walk(payload, "");

  if (blocked.size > 0) {
    const blockedFields = Array.from(blocked);
    return {
      violated: true,
      blocked_fields: blockedFields,
      sharia_basis: "QS. Al-Hujurat [49]: 12 (Larangan Tajassus) & Data Minimization",
      explanation: `Permintaan ditolak karena menyertakan atribut pelacakan atau identitas berlebih (${blockedFields.join(", ")}). TapakMasjid menolak pengumpulan data di luar kebutuhan fungsional masjid.`,
    };
  }

  return {
    violated: false,
    blocked_fields: [],
    sharia_basis: "QS. Al-Hujurat [49]: 12 (Patuh Anti-Tajassus)",
    explanation: "Payload lolos verifikasi minimisasi data dan bebas atribut pelacakan.",
  };
}

export type ProtectedAction =
  | "events:create"
  | "events:delete"
  | "stewards:manage_roles"
  | "treasury:create"
  | "vault:read_own"
  | "vault:write_own"
  | "vault:delete_own"
  | "sovereignty:access"
  | "sovereignty:export"
  | "sovereignty:erase"
  | "audit:read_all"
  | "audit:verify_chain";

const ROLE_PERMISSIONS: Record<UserRole, readonly ProtectedAction[]> = {
  jamaah: [
    "vault:read_own",
    "vault:write_own",
    "vault:delete_own",
    "sovereignty:access",
    "sovereignty:export",
    "sovereignty:erase",
    "audit:verify_chain",
  ],
  takmir: [
    "events:create",
    "events:delete",
    "stewards:manage_roles",
    "vault:read_own",
    "vault:write_own",
    "vault:delete_own",
    "sovereignty:access",
    "sovereignty:export",
    "sovereignty:erase",
    "audit:verify_chain",
  ],
  bendahara: [
    "treasury:create",
    "vault:read_own",
    "vault:write_own",
    "vault:delete_own",
    "sovereignty:access",
    "sovereignty:export",
    "sovereignty:erase",
    "audit:verify_chain",
  ],
  auditor_syariah: [
    "vault:read_own",
    "vault:write_own",
    "vault:delete_own",
    "sovereignty:access",
    "sovereignty:export",
    "sovereignty:erase",
    "audit:read_all",
    "audit:verify_chain",
  ],
};

export const ROLE_DESCRIPTIONS: Record<
  UserRole,
  { label: string; scope: string; boundary: string }
> = {
  jamaah: {
    label: "Jamaah",
    scope: "Akses informasi publik masjid, brankas E2EE pribadi, dan kedaulatan data mandiri.",
    boundary: "Tidak dapat mengubah agenda takmir, buku kas bendahara, atau log audit pengguna lain.",
  },
  takmir: {
    label: "Takmir Masjid",
    scope: "Mengelola agenda kajian, pengumuman kegiatan, serta penetapan peran pengurus masjid.",
    boundary: "Tidak dapat menginput buku kas bendahara dan tidak memiliki akses ke brankas E2EE jamaah.",
  },
  bendahara: {
    label: "Bendahara Kas",
    scope: "Mencatat pemasukan dan pengeluaran kas masjid secara agregat anonim.",
    boundary: "Tidak dapat mengelola agenda takmir dan tidak memiliki akses ke data brankas pribadi jamaah.",
  },
  auditor_syariah: {
    label: "Auditor Syariah",
    scope: "Meninjau seluruh log audit kepatuhan dan memverifikasi integritas rantai hash SHA-256.",
    boundary: "Hanya membaca metadata audit (tanpa konten plaintext brankas) dan tidak mengubah data operasional.",
  },
};

export function authorizeAction(role: UserRole, action: ProtectedAction): RbacDecision {
  const allowedActions = ROLE_PERMISSIONS[role];
  const allowed = allowedActions.includes(action);

  if (allowed) {
    return {
      allowed: true,
      role,
      action,
      sharia_basis: "QS. An-Nisa [4]: 58 (Amanah Kewenangan Peran)",
      maqashid: "Hifz al-Nafs, Hifz al-Irdh & Hifz al-Mal",
      reason: `Peran '${role}' berwenang menjalankan aksi '${action}' sesuai prinsip least privilege.`,
    };
  }

  return {
    allowed: false,
    role,
    action,
    sharia_basis: "QS. An-Nisa [4]: 58 & QS. Al-Hujurat [49]: 12 (Pemisahan Kewenangan)",
    maqashid: "Hifz al-Irdh & Pencegahan Penyalahgunaan Wewenang",
    reason: `Akses ditolak: peran '${role}' tidak memiliki mandat untuk aksi '${action}'.`,
  };
}

export function getRbacMatrixRows(): Array<{
  action: ProtectedAction;
  description: string;
  jamaah: boolean;
  takmir: boolean;
  bendahara: boolean;
  auditor_syariah: boolean;
}> {
  const catalog: Array<{ action: ProtectedAction; description: string }> = [
    { action: "events:create", description: "Menambah agenda dan pengumuman masjid" },
    { action: "events:delete", description: "Menghapus agenda masjid" },
    { action: "stewards:manage_roles", description: "Mengangkat atau mengubah peran pengurus masjid" },
    { action: "treasury:create", description: "Mencatat pemasukan/pengeluaran kas anonim" },
    { action: "vault:read_own", description: "Membaca ciphertext brankas E2EE milik sendiri" },
    { action: "vault:write_own", description: "Menyimpan catatan terenkripsi E2EE milik sendiri" },
    { action: "sovereignty:access", description: "Meninjau laporan hak akses data sendiri" },
    { action: "sovereignty:export", description: "Mengekspor salinan data portabel (JSON + SHA-256)" },
    { action: "sovereignty:erase", description: "Menghapus akun permanen & cryptographic shredding" },
    { action: "audit:read_all", description: "Membaca seluruh jejak audit lintas peran" },
    { action: "audit:verify_chain", description: "Memverifikasi keutuhan rantai hash audit" },
  ];

  return catalog.map((item) => ({
    action: item.action,
    description: item.description,
    jamaah: ROLE_PERMISSIONS.jamaah.includes(item.action),
    takmir: ROLE_PERMISSIONS.takmir.includes(item.action),
    bendahara: ROLE_PERMISSIONS.bendahara.includes(item.action),
    auditor_syariah: ROLE_PERMISSIONS.auditor_syariah.includes(item.action),
  }));
}
