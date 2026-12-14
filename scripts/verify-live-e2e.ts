import assert from "node:assert/strict";
import { decryptVaultNote, encryptVaultNote } from "../src/lib/crypto/clientVault";
import { sha256Hex } from "../src/lib/crypto/serverSecurity";

const BASE = process.env.TAPAKMASJID_BASE_URL || "http://localhost:3000";

function extractCookie(res: Response): string {
  const raw = res.headers.get("set-cookie");
  if (!raw) return "";
  const first = raw.split(";")[0];
  return first || "";
}

async function run() {
  const log: string[] = [];

  // 1. HTML document & Anti-Tajassus HTTP headers
  const homeRes = await fetch(`${BASE}/`);
  assert.equal(homeRes.status, 200);
  const homeHtml = await homeRes.text();
  assert.ok(homeHtml.includes('lang="id"'), "Missing <html lang='id'>");
  assert.ok(homeHtml.includes("TapakMasjid"), "Missing TapakMasjid wordmark");
  assert.equal(homeHtml.includes("\u2014"), false, "Em dash found in rendered HTML!");
  assert.equal(homeRes.headers.get("x-frame-options"), "DENY");
  assert.ok(homeRes.headers.get("permissions-policy")?.includes("geolocation=()"));
  assert.equal(homeRes.headers.get("referrer-policy"), "no-referrer");
  log.push("PASS 01: GET / -> HTTP 200, lang=id, zero em-dash, Anti-Tajassus HTTP headers active");

  // 2. Health & Public Overview
  const healthRes = await fetch(`${BASE}/api/health`);
  const health = await healthRes.json();
  assert.equal(healthRes.status, 200);
  assert.equal(health.privacy_guarantees.gps_permission_requested, false);
  assert.equal(health.privacy_guarantees.third_party_trackers, false);
  log.push(`PASS 02: GET /api/health -> HTTP 200 (storage_mode=${health.storage_mode})`);

  const ovRes = await fetch(`${BASE}/api/public/overview?city=makassar`);
  const ov = await ovRes.json();
  assert.equal(ovRes.status, 200);
  assert.equal(ov.prayer_times.city, "Makassar");
  assert.ok(ov.prayer_times.times.subuh.includes("WITA"));
  assert.ok(ov.events.length >= 3);
  assert.ok(ov.treasury_summary.saldo_idr > 0);
  assert.equal(ov.rbac_matrix.length, 11);
  log.push("PASS 03: GET /api/public/overview?city=makassar -> WITA local prayer times + events + anonymous kas");

  // 3. Anti-Tajassus block on register
  const badRegRes = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      pseudonym: "uji_tajassus",
      password: "PasswordAman2026!",
      role: "jamaah",
      consent_accepted: true,
      nik: "3273010101010001",
      latitude: -6.9175,
    }),
  });
  assert.equal(badRegRes.status, 422);
  const badReg = await badRegRes.json();
  assert.equal(badReg.code, "TAJASSUS_BLOCKED");
  log.push("PASS 04: POST /api/auth/register with NIK+GPS -> HTTP 422 TAJASSUS_BLOCKED");

  // 3B. Public Signup Privilege Escalation Guard (Jamaah-only)
  const selfPromoteRes = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      pseudonym: "penyusup_bendahara",
      password: "PasswordAman2026!",
      role: "bendahara",
      consent_accepted: true,
    }),
  });
  assert.equal(selfPromoteRes.status, 403);
  const selfPromoteBody = await selfPromoteRes.json();
  assert.equal(selfPromoteBody.code, "SELF_PRIVILEGE_ESCALATION_DENIED");
  log.push(
    "PASS 04B: Public Signup Guard -> self-registration as bendahara rejected (HTTP 403)"
  );

  // 4. Clean pseudonymous registration
  const tmpPseudonym = `e2e_jamaah_${Date.now().toString().slice(-6)}`;
  const regRes = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      pseudonym: tmpPseudonym,
      password: "PasswordAman2026!",
      role: "jamaah",
      retention_days: 365,
      consent_accepted: true,
    }),
  });
  assert.equal(regRes.status, 201);
  const jamaahCookie = extractCookie(regRes);
  assert.ok(jamaahCookie.startsWith("tapakmasjid_session="));
  log.push(`PASS 05: POST /api/auth/register (${tmpPseudonym}) -> HTTP 201 + HttpOnly HMAC cookie`);

  // 5. Jamaah RBAC boundary enforcement
  const jEvRes = await fetch(`${BASE}/api/events`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: jamaahCookie },
    body: JSON.stringify({
      title: "Percobaan Illegal",
      category: "kajian",
      speaker: "X",
      event_date: "2026-12-20",
      event_time: "19:00 WIB",
      location: "Aula",
    }),
  });
  assert.equal(jEvRes.status, 403);

  const jTrRes = await fetch(`${BASE}/api/treasury`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: jamaahCookie },
    body: JSON.stringify({
      entry_type: "pemasukan",
      category: "infaq_jumat",
      amount_idr: 50000,
      description: "Percobaan Illegal",
      entry_date: "2026-12-20",
    }),
  });
  assert.equal(jTrRes.status, 403);

  const jStewardRes = await fetch(`${BASE}/api/stewards/roles`, {
    headers: { Cookie: jamaahCookie },
  });
  assert.equal(jStewardRes.status, 403);
  log.push("PASS 06: Jamaah RBAC boundaries -> events (403), treasury (403), stewards/roles (403)");

  // 6. E2EE Vault: reject plaintext, accept ciphertext, verify server blindness + local decrypt
  const plainAttempt = await fetch(`${BASE}/api/vault`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: jamaahCookie },
    body: JSON.stringify({
      category: "konsultasi_syariah",
      title: "Harus ditolak karena plaintext",
      body: "Plaintext tidak boleh masuk server",
    }),
  });
  assert.equal(plainAttempt.status, 400);

  const passphrase = "BrankasE2EE_2026!";
  const envelope = await encryptVaultNote({
    category: "konsultasi_syariah",
    title: "Rahasia Zakat Keluarga",
    body: "Nominal zakat pribadi Rp7.500.000 untuk kerabat di Cibiru.",
    passphrase,
  });
  const saveVaultRes = await fetch(`${BASE}/api/vault`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: jamaahCookie },
    body: JSON.stringify(envelope),
  });
  assert.equal(saveVaultRes.status, 201);

  const listVaultRes = await fetch(`${BASE}/api/vault`, {
    headers: { Cookie: jamaahCookie },
  });
  const listVault = await listVaultRes.json();
  assert.equal(listVault.records.length, 1);
  assert.equal(JSON.stringify(listVault.records[0]).includes("Rahasia Zakat Keluarga"), false);
  const decrypted = await decryptVaultNote(listVault.records[0], passphrase);
  assert.equal(decrypted.title, "Rahasia Zakat Keluarga");
  await assert.rejects(() => decryptVaultNote(listVault.records[0], "SalahTotal999!"));
  log.push("PASS 07: E2EE Vault -> plaintext rejected (400), AES-256-GCM stored blind, local decrypt ok, wrong passphrase rejected");

  // 7. Data Sovereignty: Access, Retention, SHA-256 JSON Export, Right to Erasure
  const accessRes = await fetch(`${BASE}/api/sovereignty/access`, {
    headers: { Cookie: jamaahCookie },
  });
  const access = await accessRes.json();
  assert.equal(accessRes.status, 200);
  assert.equal(access.vault_summary.record_count, 1);

  const retRes = await fetch(`${BASE}/api/sovereignty/retention`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: jamaahCookie },
    body: JSON.stringify({ retention_days: 180 }),
  });
  const ret = await retRes.json();
  assert.equal(retRes.status, 200);
  assert.equal(ret.account.retention_days, 180);

  const exportRes = await fetch(`${BASE}/api/sovereignty/export`, {
    headers: { Cookie: jamaahCookie },
  });
  assert.equal(exportRes.status, 200);
  const exportBundle = await exportRes.json();
  const { integrity, ...core } = exportBundle;
  assert.equal(sha256Hex(JSON.stringify(core)), integrity.bundle_sha256);

  const badEraseRes = await fetch(`${BASE}/api/sovereignty/erase`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: jamaahCookie },
    body: JSON.stringify({
      password: "PasswordSalah!",
      confirmation_phrase: "HAPUS AMANAH SAYA",
    }),
  });
  assert.equal(badEraseRes.status, 401);

  const eraseRes = await fetch(`${BASE}/api/sovereignty/erase`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: jamaahCookie },
    body: JSON.stringify({
      password: "PasswordAman2026!",
      confirmation_phrase: "HAPUS AMANAH SAYA",
    }),
  });
  const eraseData = await eraseRes.json();
  assert.equal(eraseRes.status, 200);
  assert.equal(eraseData.erased, true);
  assert.equal(eraseData.deleted_vault_records, 1);

  const afterMeRes = await fetch(`${BASE}/api/auth/me`, {
    headers: { Cookie: jamaahCookie },
  });
  const afterMe = await afterMeRes.json();
  assert.equal(afterMe.authenticated, false);
  log.push("PASS 08: Data Sovereignty -> Access + Retention(180d) + Verified SHA-256 Export + Cryptographic Erasure verified");

  // 8. Takmir role flow (create + delete event, denied treasury)
  const takmirLogin = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pseudonym: "takmir_amanah", password: "Amanah2026!" }),
  });
  assert.equal(takmirLogin.status, 200);
  const takmirCookie = extractCookie(takmirLogin);

  const evCreate = await fetch(`${BASE}/api/events`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: takmirCookie },
    body: JSON.stringify({
      title: "Agenda Uji Takmir E2E",
      category: "kajian",
      speaker: "Ust. Penguji",
      event_date: "2026-12-25",
      event_time: "19:30 WIB",
      location: "Ruang Utama",
      notes: "Catatan uji",
    }),
  });
  assert.equal(evCreate.status, 201);
  const createdEv = (await evCreate.json()).event;

  const evDelete = await fetch(`${BASE}/api/events/${createdEv.id}`, {
    method: "DELETE",
    headers: { Cookie: takmirCookie },
  });
  assert.equal(evDelete.status, 200);

  const takmirTreasury = await fetch(`${BASE}/api/treasury`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: takmirCookie },
    body: JSON.stringify({
      entry_type: "pemasukan",
      category: "infaq_jumat",
      amount_idr: 10000,
      description: "Harus ditolak",
      entry_date: "2026-12-25",
    }),
  });
  assert.equal(takmirTreasury.status, 403);

  // 8B. Takmir Role Assignment Flow (promote jamaah -> bendahara, anti-self-demote, cleanup)
  const candPseudonym = `e2e_calon_${Date.now().toString().slice(-6)}`;
  const candReg = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      pseudonym: candPseudonym,
      password: "PasswordAman2026!",
      consent_accepted: true,
    }),
  });
  assert.equal(candReg.status, 201);
  const candData = await candReg.json();
  const candCookie = extractCookie(candReg);
  assert.equal(candData.account.role, "jamaah");

  const listAccRes = await fetch(`${BASE}/api/stewards/roles`, {
    headers: { Cookie: takmirCookie },
  });
  assert.equal(listAccRes.status, 200);
  const listAccData = await listAccRes.json();
  const takmirSelf = listAccData.accounts.find(
    (a: { pseudonym: string }) => a.pseudonym === "takmir_amanah"
  );
  assert.ok(takmirSelf);

  const selfDemote = await fetch(`${BASE}/api/stewards/roles`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: takmirCookie },
    body: JSON.stringify({ account_id: takmirSelf.id, role: "jamaah" }),
  });
  assert.equal(selfDemote.status, 400);

  const promoteRes = await fetch(`${BASE}/api/stewards/roles`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", Cookie: takmirCookie },
    body: JSON.stringify({ account_id: candData.account.id, role: "bendahara" }),
  });
  assert.equal(promoteRes.status, 200);

  const candMe = await (await fetch(`${BASE}/api/auth/me`, { headers: { Cookie: candCookie } })).json();
  assert.equal(candMe.account.role, "bendahara");

  const eraseCand = await fetch(`${BASE}/api/sovereignty/erase`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: candCookie },
    body: JSON.stringify({
      password: "PasswordAman2026!",
      confirmation_phrase: "HAPUS AMANAH SAYA",
    }),
  });
  assert.equal(eraseCand.status, 200);
  log.push(
    "PASS 09: Takmir RBAC & Role Assignment -> events ok, treasury (403), promote jamaah->bendahara live ok, anti-self-demote (400)"
  );

  // 9. Bendahara role flow (reject 16-digit NIK in donor_label, denied events)
  const bendLogin = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pseudonym: "bendahara_amanah", password: "Amanah2026!" }),
  });
  assert.equal(bendLogin.status, 200);
  const bendCookie = extractCookie(bendLogin);

  const bendNikRes = await fetch(`${BASE}/api/treasury`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: bendCookie },
    body: JSON.stringify({
      entry_type: "pemasukan",
      category: "infaq_jumat",
      amount_idr: 250000,
      description: "Infaq dengan NIK tersisip",
      donor_label: "Donatur 3273011203990005",
      entry_date: "2026-12-25",
    }),
  });
  assert.equal(bendNikRes.status, 422);
  log.push("PASS 10: Bendahara Anti-Tajassus -> 16-digit NIK in donor_label rejected HTTP 422");

  // 10. Auditor Syariah & Tajassus Probe + Audit Chain Verify
  const probeBad = await fetch(`${BASE}/api/privacy/tajassus-probe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nik: "3273010101010001", imei: "123456789012345" }),
  });
  assert.equal(probeBad.status, 422);

  const probeGood = await fetch(`${BASE}/api/privacy/tajassus-probe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pseudonym: "jamaah_bandung", city_preset: "bandung" }),
  });
  assert.equal(probeGood.status, 200);

  const audLogin = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pseudonym: "auditor_amanah", password: "Amanah2026!" }),
  });
  assert.equal(audLogin.status, 200);
  const audCookie = extractCookie(audLogin);

  const audRes = await fetch(`${BASE}/api/audit`, {
    headers: { Cookie: audCookie },
  });
  const audData = await audRes.json();
  assert.equal(audData.scope, "full_auditor_syariah");
  assert.equal(audData.chain_verification.valid, true);

  const verRes = await fetch(`${BASE}/api/audit/verify`);
  const verData = await verRes.json();
  assert.equal(verData.verification.valid, true);
  log.push(
    `PASS 11: Auditor Syariah & Hash Chain -> valid=true (${verData.verification.checked_entries} chained entries verified)`
  );

  for (const line of log) {
    console.log(line);
  }
}

run().catch((err) => {
  console.error("E2E VERIFICATION FAILED:", err);
  process.exit(1);
});
