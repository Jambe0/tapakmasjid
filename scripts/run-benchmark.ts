import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { decryptVaultNote, DEFAULT_PBKDF2_ITERATIONS, encryptVaultNote } from "../src/lib/crypto/clientVault";
import {
  AUDIT_GENESIS_HASH,
  computeAuditEntryHash,
  hashPassword,
  verifyAuditChain,
  verifyPassword,
} from "../src/lib/crypto/serverSecurity";
import { authorizeAction, detectTajassusViolation } from "../src/lib/sharia/policyEngine";
import { calculateLocalPrayerTimes } from "../src/lib/mosque/prayerTimes";
import type { AuditLogEntry } from "../src/types/amanah";

function stats(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const avg = sum / sorted.length;
  const p50 = sorted[Math.floor(sorted.length * 0.5)];
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
  return {
    runs: sorted.length,
    mean_ms: Number(avg.toFixed(3)),
    median_ms: Number(p50.toFixed(3)),
    p95_ms: Number(p95.toFixed(3)),
    min_ms: Number(sorted[0].toFixed(3)),
    max_ms: Number(sorted[sorted.length - 1].toFixed(3)),
  };
}

async function main() {
  const startedAt = new Date().toISOString();

  // 1. E2EE Client Encryption / Decryption across payload sizes (PBKDF2 210k + AES-256-GCM)
  const payloadSizes = [256, 1024, 4096];
  const e2eeBenchmarks: Record<string, unknown> = {};

  for (const byteSize of payloadSizes) {
    const encTimes: number[] = [];
    const decTimes: number[] = [];
    let expansionRatio = 0;
    const bodyText = "Amanah masjid bebas tajassus. ".repeat(Math.ceil(byteSize / 30)).slice(0, byteSize);

    for (let i = 0; i < 15; i += 1) {
      const t0 = performance.now();
      const env = await encryptVaultNote({
        category: "konsultasi_syariah",
        title: `Benchmark ${byteSize}B #${i}`,
        body: bodyText,
        passphrase: "BenchmarkPassphrase2026!",
      });
      const t1 = performance.now();
      const plain = await decryptVaultNote(env, "BenchmarkPassphrase2026!");
      const t2 = performance.now();

      if (plain.body.length !== bodyText.length) {
        throw new Error("Benchmark verification mismatch");
      }

      encTimes.push(t1 - t0);
      decTimes.push(t2 - t1);
      expansionRatio = Number((env.ciphertext_b64.length / byteSize).toFixed(2));
    }

    e2eeBenchmarks[`${byteSize}B`] = {
      pbkdf2_iterations: DEFAULT_PBKDF2_ITERATIONS,
      encrypt: stats(encTimes),
      decrypt: stats(decTimes),
      base64_ciphertext_size_ratio: expansionRatio,
    };
  }

  // 2. Anti-Tajassus Guard Throughput (1,000 mixed requests: 500 malicious, 500 clean)
  const tajassusSamples: number[] = [];
  let maliciousDetected = 0;
  let falsePositives = 0;

  for (let i = 0; i < 1000; i += 1) {
    const isMalicious = i % 2 === 0;
    const payload = isMalicious
      ? {
          pseudonym: `user_${i}`,
          nik: "3273010101010001",
          nested: { latitude: -6.91, imei: "356938035643809" },
        }
      : {
          pseudonym: `user_${i}`,
          city_preset: "bandung",
          consent_version: "amanah-v1.0",
        };
    const t0 = performance.now();
    const res = detectTajassusViolation(payload, { inspectStringsForNik: true });
    const t1 = performance.now();
    tajassusSamples.push(t1 - t0);
    if (isMalicious && res.violated) maliciousDetected += 1;
    if (!isMalicious && res.violated) falsePositives += 1;
  }

  // 3. RBAC Policy Engine Evaluation (1,000 checks)
  const rbacSamples: number[] = [];
  const roles = ["jamaah", "takmir", "bendahara", "auditor_syariah"] as const;
  const actions = ["events:create", "treasury:create", "vault:write_own", "audit:read_all"] as const;
  for (let i = 0; i < 1000; i += 1) {
    const r = roles[i % roles.length];
    const a = actions[(i >> 2) % actions.length];
    const t0 = performance.now();
    authorizeAction(r, a);
    const t1 = performance.now();
    rbacSamples.push(t1 - t0);
  }

  // 4. Hash-Chained Audit Log Construction & Verification (200 entries)
  const chainEntries: AuditLogEntry[] = [];
  let prevHash = AUDIT_GENESIS_HASH;
  const appendSamples: number[] = [];

  for (let seq = 1; seq <= 200; seq += 1) {
    const t0 = performance.now();
    const base: Omit<AuditLogEntry, "entry_hash"> = {
      seq,
      id: `bench-audit-${seq}`,
      created_at: new Date().toISOString(),
      actor_pseudonym: `aktor_${seq % 10}`,
      actor_role: roles[seq % roles.length],
      action: "bench:operation",
      resource: `res:${seq}`,
      decision: seq % 7 === 0 ? "BLOCK_TAJASSUS" : "ALLOW",
      sharia_basis: "QS. An-Nisa [4]: 58",
      metadata: { index: seq },
      prev_hash: prevHash,
    };
    const entryHash = computeAuditEntryHash(base);
    const t1 = performance.now();
    appendSamples.push(t1 - t0);
    chainEntries.push({ ...base, entry_hash: entryHash });
    prevHash = entryHash;
  }

  const verifySamples: number[] = [];
  for (let i = 0; i < 30; i += 1) {
    const t0 = performance.now();
    const res = verifyAuditChain(chainEntries);
    const t1 = performance.now();
    if (!res.valid) throw new Error("Audit chain verification failed during benchmark");
    verifySamples.push(t1 - t0);
  }

  // 5. scrypt Password Hashing & Verification (10 runs)
  const hashTimes: number[] = [];
  const verifyPwdTimes: number[] = [];
  for (let i = 0; i < 10; i += 1) {
    const t0 = performance.now();
    const h = hashPassword(`AmanahTest_${i}!`);
    const t1 = performance.now();
    const ok = verifyPassword(`AmanahTest_${i}!`, h);
    const t2 = performance.now();
    if (!ok) throw new Error("Password verification failed");
    hashTimes.push(t1 - t0);
    verifyPwdTimes.push(t2 - t1);
  }

  // 6. Local Deterministic Prayer Time Calculation (500 runs)
  const prayerSamples: number[] = [];
  for (let i = 0; i < 500; i += 1) {
    const t0 = performance.now();
    calculateLocalPrayerTimes("bandung");
    const t1 = performance.now();
    prayerSamples.push(t1 - t0);
  }

  const report = {
    meta: {
      project: "TapakMasjid",
      executed_at: startedAt,
      node_version: process.version,
      platform: `${os.platform()} ${os.arch()}`,
      cpu_model: os.cpus()[0]?.model ?? "unknown",
      cpu_cores: os.cpus().length,
    },
    e2ee_webcrypto: e2eeBenchmarks,
    anti_tajassus_guard: {
      total_payloads: 1000,
      malicious_payloads: 500,
      malicious_blocked: maliciousDetected,
      detection_rate_percent: Number(((maliciousDetected / 500) * 100).toFixed(2)),
      false_positives: falsePositives,
      latency: stats(tajassusSamples),
    },
    rbac_policy_engine: {
      latency: stats(rbacSamples),
    },
    audit_hash_chain_200_entries: {
      append_single_entry: stats(appendSamples),
      verify_full_chain_200: stats(verifySamples),
    },
    scrypt_password_kdf: {
      hash: stats(hashTimes),
      verify: stats(verifyPwdTimes),
    },
    offline_prayer_calculator: {
      latency: stats(prayerSamples),
    },
  };

  const outDir = path.join(process.cwd(), "docs");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "benchmark-results.json");
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2), "utf8");
  console.log(`Benchmark completed and saved to ${outPath}`);
  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
