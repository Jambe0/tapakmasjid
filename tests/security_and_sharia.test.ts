import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  authorizeAction,
  detectTajassusViolation,
  getRbacMatrixRows,
  SHARIA_REFERENCES,
} from "@/lib/sharia/policyEngine";
import {
  decryptVaultNote,
  DEFAULT_PBKDF2_ITERATIONS,
  encryptVaultNote,
} from "@/lib/crypto/clientVault";
import {
  hashPassword,
  isPrivilegedRole,
  signSessionToken,
  verifyAuditChain,
  verifyPassword,
  verifySessionToken,
} from "@/lib/crypto/serverSecurity";
import { calculateLocalPrayerTimes, PRESET_CITIES } from "@/lib/mosque/prayerTimes";
import { getRepository, resetRepositoryInstance } from "@/lib/db/repository";

let tempSandboxPath: string | null = null;

afterEach(() => {
  delete process.env.TAPAKMASJID_SANDBOX_FILE;
  resetRepositoryInstance();
  if (tempSandboxPath && fs.existsSync(tempSandboxPath)) {
    fs.rmSync(tempSandboxPath, { force: true });
    tempSandboxPath = null;
  }
});

describe("1. Anti-Tajassus Guard (QS. Al-Hujurat: 12)", () => {
  it("menolak payload dengan atribut pelacakan langsung maupun bersarang", () => {
    const result = detectTajassusViolation({
      pseudonym: "jamaah_uji",
      nik: "3273010101010001",
      telemetry: {
        latitude: -6.9175,
        longitude: 107.6191,
        device_fingerprint: "fp-xyz",
      },
    });

    expect(result.violated).toBe(true);
    expect(result.blocked_fields).toContain("nik");
    expect(result.blocked_fields).toContain("telemetry.latitude");
    expect(result.blocked_fields).toContain("telemetry.longitude");
    expect(result.blocked_fields).toContain("telemetry.device_fingerprint");
    expect(result.sharia_basis).toContain("Al-Hujurat");
  });

  it("mendeteksi pola 16 digit NIK yang disisipkan pada teks bebas donatur", () => {
    const result = detectTajassusViolation(
      { donor_label: "Donatur 3273011203990005 Bandung" },
      { inspectStringsForNik: true }
    );
    expect(result.violated).toBe(true);
    expect(result.blocked_fields.some((f) => f.includes("pola_16_digit_mirip_NIK"))).toBe(true);
  });

  it("mengizinkan payload minimisasi data tanpa atribut pelacakan", () => {
    const result = detectTajassusViolation({
      pseudonym: "jamaah_bandung",
      city_preset: "bandung",
      consent_version: "amanah-v1.0",
    });
    expect(result.violated).toBe(false);
    expect(result.blocked_fields).toHaveLength(0);
  });
});

describe("2. RBAC Least Privilege Policy Engine (QS. An-Nisa: 58)", () => {
  it("memisahkan kewenangan Jamaah, Takmir, Bendahara, dan Auditor Syariah secara tegas", () => {
    expect(authorizeAction("jamaah", "events:create").allowed).toBe(false);
    expect(authorizeAction("jamaah", "treasury:create").allowed).toBe(false);
    expect(authorizeAction("jamaah", "audit:read_all").allowed).toBe(false);
    expect(authorizeAction("jamaah", "vault:write_own").allowed).toBe(true);
    expect(authorizeAction("jamaah", "sovereignty:erase").allowed).toBe(true);

    expect(authorizeAction("takmir", "events:create").allowed).toBe(true);
    expect(authorizeAction("takmir", "events:delete").allowed).toBe(true);
    expect(authorizeAction("takmir", "stewards:manage_roles").allowed).toBe(true);
    expect(authorizeAction("takmir", "treasury:create").allowed).toBe(false);

    expect(authorizeAction("bendahara", "treasury:create").allowed).toBe(true);
    expect(authorizeAction("bendahara", "events:create").allowed).toBe(false);
    expect(authorizeAction("bendahara", "stewards:manage_roles").allowed).toBe(false);

    expect(authorizeAction("auditor_syariah", "audit:read_all").allowed).toBe(true);
    expect(authorizeAction("auditor_syariah", "audit:verify_chain").allowed).toBe(true);
    expect(authorizeAction("auditor_syariah", "events:create").allowed).toBe(false);
    expect(authorizeAction("auditor_syariah", "treasury:create").allowed).toBe(false);
    expect(authorizeAction("auditor_syariah", "stewards:manage_roles").allowed).toBe(false);
  });

  it("menyediakan katalog dalil syariat dan matriks RBAC lengkap", () => {
    expect(SHARIA_REFERENCES.length).toBeGreaterThanOrEqual(5);
    expect(getRbacMatrixRows().length).toBe(11);
  });
});

describe("3. Zero-Knowledge Client E2EE (PBKDF2-SHA256 + AES-256-GCM)", () => {
  it("mengenkripsi dan mendekripsi catatan dengan kebutaan server penuh", async () => {
    const secretTitle = "Konsultasi Zakat Mal Pribadi";
    const secretBody = "Rencana penyaluran zakat Rp12.500.000 kepada mustahik sekitar Cibiru.";
    const passphrase = "FrasaSandiBrankas2026!";

    const envelope = await encryptVaultNote({
      category: "konsultasi_syariah",
      title: secretTitle,
      body: secretBody,
      passphrase,
    });

    expect(envelope.algorithm).toBe("AES-256-GCM");
    expect(envelope.kdf).toBe("PBKDF2-SHA256");
    expect(envelope.kdf_iterations).toBe(DEFAULT_PBKDF2_ITERATIONS);
    expect(envelope.ciphertext_b64).not.toContain(secretTitle);
    expect(envelope.ciphertext_b64).not.toContain("12.500.000");

    const decrypted = await decryptVaultNote(envelope, passphrase);
    expect(decrypted.title).toBe(secretTitle);
    expect(decrypted.body).toBe(secretBody);
  });

  it("menghasilkan ciphertext berbeda untuk plaintext identik (salt & IV acak)", async () => {
    const params = {
      category: "amanah_keluarga" as const,
      title: "Catatan Sama",
      body: "Isi yang sama persis",
      passphrase: "FrasaSandiIdentik2026!",
    };
    const first = await encryptVaultNote(params);
    const second = await encryptVaultNote(params);

    expect(first.salt_b64).not.toBe(second.salt_b64);
    expect(first.iv_b64).not.toBe(second.iv_b64);
    expect(first.ciphertext_b64).not.toBe(second.ciphertext_b64);
  });

  it("menolak dekripsi dengan frasa sandi salah maupun ciphertext termodifikasi", async () => {
    const envelope = await encryptVaultNote({
      category: "pengingat_ibadah",
      title: "Target Khatam",
      body: "Satu juz per hari selama Ramadan.",
      passphrase: "KunciAsliBenar2026!",
    });

    await expect(decryptVaultNote(envelope, "KunciSalahTotal999!")).rejects.toThrow(/Dekripsi gagal/);

    const rawBytes = Buffer.from(envelope.ciphertext_b64, "base64");
    rawBytes[0] = rawBytes[0] ^ 0xff;
    const tampered = {
      ...envelope,
      ciphertext_b64: rawBytes.toString("base64"),
    };
    await expect(decryptVaultNote(tampered, "KunciAsliBenar2026!")).rejects.toThrow(
      /Integritas ciphertext tidak valid/
    );
  });
});

describe("4. Keamanan Kata Sandi, Sesi HMAC, dan Rantai Hash Audit", () => {
  it("memverifikasi hash scrypt dan token sesi bertanda-tangan", () => {
    const h1 = hashPassword("SandiKuat2026!");
    const h2 = hashPassword("SandiKuat2026!");
    expect(h1).not.toBe(h2);
    expect(verifyPassword("SandiKuat2026!", h1)).toBe(true);
    expect(verifyPassword("SandiSalah!", h1)).toBe(false);

    const token = signSessionToken({
      id: "user-123",
      pseudonym: "jamaah_uji",
      role: "jamaah",
    });
    const decoded = verifySessionToken(token);
    expect(decoded?.sub).toBe("user-123");
    expect(decoded?.role).toBe("jamaah");

    const tamperedToken = `${token.slice(0, -2)}AA`;
    expect(verifySessionToken(tamperedToken)).toBeNull();
  });

  it("mengenali peran pengurus dan memperbarui peran akun tanpa membocorkan password_hash", async () => {
    expect(isPrivilegedRole("jamaah")).toBe(false);
    expect(isPrivilegedRole("takmir")).toBe(true);
    expect(isPrivilegedRole("bendahara")).toBe(true);
    expect(isPrivilegedRole("auditor_syariah")).toBe(true);

    tempSandboxPath = path.join(os.tmpdir(), `tapakmasjid-role-${Date.now()}.json`);
    process.env.TAPAKMASJID_SANDBOX_FILE = tempSandboxPath;
    resetRepositoryInstance();

    const repo = getRepository();
    const created = await repo.createAccount({
      pseudonym: "calon_bendahara_uji",
      role: "jamaah",
      password_hash: hashPassword("UjiPeran2026!"),
    });

    const promoted = await repo.updateAccountRole(created.id, "bendahara");
    expect(promoted?.role).toBe("bendahara");

    const publicList = await repo.listAccountsPublic();
    const found = publicList.find((acc) => acc.id === created.id);
    expect(found?.role).toBe("bendahara");
    expect("password_hash" in (found ?? {})).toBe(false);
  });

  it("mendeteksi manipulasi satu karakter pada rantai hash audit", async () => {
    tempSandboxPath = path.join(os.tmpdir(), `tapakmasjid-test-${Date.now()}.json`);
    process.env.TAPAKMASJID_SANDBOX_FILE = tempSandboxPath;
    resetRepositoryInstance();

    const repo = getRepository();
    await repo.appendAuditLog({
      actor_pseudonym: "auditor_amanah",
      actor_role: "auditor_syariah",
      action: "audit:test_1",
      resource: "audit_chain",
      decision: "ALLOW",
      sharia_basis: "Al-Shidq",
    });
    await repo.appendAuditLog({
      actor_pseudonym: "jamaah_demo",
      actor_role: "jamaah",
      action: "vault:store_ciphertext",
      resource: "e2ee_vault_records",
      decision: "ALLOW",
      sharia_basis: "Hifz al-Irdh",
    });

    const logs = await repo.listAuditLogs();
    expect(verifyAuditChain(logs).valid).toBe(true);

    // Simulasi manipulasi entri tengah oleh pihak tidak berwenang
    const tampered = logs.map((entry) =>
      entry.seq === 2 ? { ...entry, decision: "DENY" as const } : entry
    );
    const check = verifyAuditChain(tampered);
    expect(check.valid).toBe(false);
    expect(check.broken_at_seq).toBe(2);
  });
});

describe("5. Siklus Kedaulatan Data & Kalkulator Shalat Offline", () => {
  it("menjalankan hak hapus permanen sambil menjaga agregat kas dan keutuhan rantai audit", async () => {
    tempSandboxPath = path.join(os.tmpdir(), `tapakmasjid-erase-${Date.now()}.json`);
    process.env.TAPAKMASJID_SANDBOX_FILE = tempSandboxPath;
    resetRepositoryInstance();

    const repo = getRepository();
    const initialTreasury = await repo.getTreasurySummary();

    const account = await repo.createAccount({
      pseudonym: "jamaah_hapus_uji",
      role: "jamaah",
      password_hash: hashPassword("UjiHapus2026!"),
      retention_days: 90,
    });

    const envelope = await encryptVaultNote({
      category: "catatan_infaq_pribadi",
      title: "Catatan Akan Dihapus",
      body: "Nominal infaq bulanan pribadi",
      passphrase: "KunciHapus2026!",
    });
    await repo.createVaultRecord({ owner_id: account.id, ...envelope });
    expect((await repo.listVaultRecordsByOwner(account.id)).length).toBe(1);

    const erased = await repo.eraseAccountAndVault(account.id);
    expect(erased.deletedVaultRecords).toBe(1);
    expect(await repo.findAccountById(account.id)).toBeNull();
    expect((await repo.listVaultRecordsByOwner(account.id)).length).toBe(0);

    await repo.appendAuditLog({
      actor_pseudonym: "REDACTED_ERASED_USER",
      actor_role: "jamaah",
      action: "sovereignty:right_to_erasure",
      resource: "amanah_accounts:erased",
      decision: "ERASE",
      sharia_basis: "QS. An-Nisa [4]: 58",
    });

    const afterTreasury = await repo.getTreasurySummary();
    expect(afterTreasury.saldo_idr).toBe(initialTreasury.saldo_idr);
    expect(verifyAuditChain(await repo.listAuditLogs()).valid).toBe(true);
  });

  it("menghitung jadwal shalat deterministik secara lokal tanpa GPS untuk seluruh kota rujukan", () => {
    const sampleDate = new Date("2026-12-14T08:00:00+07:00");
    for (const city of PRESET_CITIES) {
      const schedule = calculateLocalPrayerTimes(city.id, sampleDate);
      expect(schedule.city).toBe(city.city);
      const order = [
        schedule.times.subuh,
        schedule.times.terbit,
        schedule.times.dzuhur,
        schedule.times.ashar,
        schedule.times.maghrib,
        schedule.times.isya,
      ].map((t) => {
        const [hh, mm] = t.split(" ")[0].split(":").map(Number);
        return hh * 60 + mm;
      });
      for (let i = 1; i < order.length; i += 1) {
        expect(order[i]).toBeGreaterThan(order[i - 1]);
      }
    }
  });
});
