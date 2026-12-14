import crypto from "node:crypto";
import type { AuditChainVerification, AuditLogEntry, UserRole } from "@/types/amanah";

export const AUDIT_GENESIS_HASH =
  "0000000000000000000000000000000000000000000000000000000000000000";

const DEFAULT_DEV_SESSION_SECRET =
  "tapakmasjid-local-dev-session-secret-replace-in-production-env";
const DEFAULT_DEV_AUDIT_KEY =
  "tapakmasjid-local-dev-audit-hmac-key-replace-in-production-env";

function getSessionSecret(): string {
  return process.env.AMANAH_SESSION_SECRET?.trim() || DEFAULT_DEV_SESSION_SECRET;
}

function getAuditHmacKey(): string {
  return process.env.AMANAH_AUDIT_HMAC_KEY?.trim() || DEFAULT_DEV_AUDIT_KEY;
}

export function isPrivilegedRole(role: UserRole): boolean {
  return role === "takmir" || role === "bendahara" || role === "auditor_syariah";
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, hexKey] = parts;
  if (!salt || !hexKey) {
    return false;
  }
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  const storedBuf = Buffer.from(hexKey, "hex");
  if (derived.length !== storedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, storedBuf);
}

export interface SessionTokenPayload {
  sub: string;
  pseudonym: string;
  role: UserRole;
  iat: number;
  exp: number;
}

// Stateless HMAC token so sessions work across serverless instances
export function signSessionToken(
  user: { id: string; pseudonym: string; role: UserRole },
  ttlSeconds = 60 * 60 * 12
): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionTokenPayload = {
    sub: user.id,
    pseudonym: user.pseudonym,
    role: user.role,
    iat: now,
    exp: now + ttlSeconds,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string): SessionTokenPayload | null {
  const segments = token.split(".");
  if (segments.length !== 2) {
    return null;
  }
  const [encodedPayload, providedSig] = segments;
  if (!encodedPayload || !providedSig) {
    return null;
  }
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encodedPayload)
    .digest("base64url");

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as SessionTokenPayload;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed.sub || !parsed.pseudonym || !parsed.role || parsed.exp <= now) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function canonicalizeMetadata(
  metadata: Record<string, string | number | boolean | null>
): string {
  const sortedKeys = Object.keys(metadata).sort();
  const ordered: Record<string, string | number | boolean | null> = {};
  for (const key of sortedKeys) {
    ordered[key] = metadata[key];
  }
  return JSON.stringify(ordered);
}

export function computeAuditEntryHash(entry: Omit<AuditLogEntry, "entry_hash">): string {
  const canonicalPayload = [
    String(entry.seq),
    entry.id,
    entry.created_at,
    entry.actor_pseudonym,
    entry.actor_role,
    entry.action,
    entry.resource,
    entry.decision,
    entry.sharia_basis,
    canonicalizeMetadata(entry.metadata),
    entry.prev_hash,
  ].join("|");

  return crypto
    .createHmac("sha256", getAuditHmacKey())
    .update(canonicalPayload, "utf8")
    .digest("hex");
}

export function verifyAuditChain(entries: AuditLogEntry[]): AuditChainVerification {
  const sorted = [...entries].sort((a, b) => a.seq - b.seq);
  let expectedPrevHash = AUDIT_GENESIS_HASH;

  for (const entry of sorted) {
    if (entry.prev_hash !== expectedPrevHash) {
      return {
        valid: false,
        checked_entries: sorted.length,
        broken_at_seq: entry.seq,
        reason: `Rantai hash terputus pada urutan #${entry.seq}: prev_hash tidak cocok dengan hash entri sebelumnya.`,
        verified_at: new Date().toISOString(),
      };
    }
    const recomputed = computeAuditEntryHash({
      seq: entry.seq,
      id: entry.id,
      created_at: entry.created_at,
      actor_pseudonym: entry.actor_pseudonym,
      actor_role: entry.actor_role,
      action: entry.action,
      resource: entry.resource,
      decision: entry.decision,
      sharia_basis: entry.sharia_basis,
      metadata: entry.metadata,
      prev_hash: entry.prev_hash,
    });
    if (recomputed !== entry.entry_hash) {
      return {
        valid: false,
        checked_entries: sorted.length,
        broken_at_seq: entry.seq,
        reason: `Integritas isi log berubah pada urutan #${entry.seq}: entry_hash hasil komputasi ulang tidak cocok.`,
        verified_at: new Date().toISOString(),
      };
    }
    expectedPrevHash = entry.entry_hash;
  }

  return {
    valid: true,
    checked_entries: sorted.length,
    broken_at_seq: null,
    reason:
      sorted.length === 0
        ? "Belum ada entri audit; rantai siap dimulai dari blok genesis."
        : `Seluruh ${sorted.length} entri audit terverifikasi utuh tanpa modifikasi sejak blok genesis.`,
    verified_at: new Date().toISOString(),
  };
}
