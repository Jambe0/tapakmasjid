import type { DecryptedVaultPayload, E2EEVaultRecord, VaultCategory } from "@/types/amanah";

export const DEFAULT_PBKDF2_ITERATIONS = 210_000;

export interface EncryptedVaultEnvelope {
  category: VaultCategory;
  algorithm: "AES-256-GCM";
  kdf: "PBKDF2-SHA256";
  kdf_iterations: number;
  salt_b64: string;
  iv_b64: string;
  ciphertext_b64: string;
  payload_sha256: string;
}

function getSubtleCrypto(): SubtleCrypto {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle) {
    throw new Error(
      "Web Crypto API tidak tersedia pada konteks peramban ini. Gunakan HTTPS atau localhost."
    );
  }
  return cryptoApi.subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(base64, "base64"));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const subtle = getSubtleCrypto();
  const encoder = new TextEncoder();
  const baseKey = await subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    { name: "PBKDF2" },
    false,
    ["deriveKey"]
  );

  return subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptVaultNote(params: {
  category: VaultCategory;
  title: string;
  body: string;
  passphrase: string;
  iterations?: number;
}): Promise<EncryptedVaultEnvelope> {
  const { category, title, body, passphrase } = params;
  const iterations = params.iterations ?? DEFAULT_PBKDF2_ITERATIONS;

  if (passphrase.trim().length < 8) {
    throw new Error("Frasa sandi brankas minimal 8 karakter untuk menjaga kekuatan kunci.");
  }

  const subtle = getSubtleCrypto();
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, iterations);

  const payload: DecryptedVaultPayload = {
    title: title.trim(),
    body: body.trim(),
    createdClientAt: new Date().toISOString(),
  };

  const encodedPlaintext = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuffer = await subtle.encrypt(
    {
      name: "AES-GCM",
      iv: iv as BufferSource,
      tagLength: 128,
    },
    key,
    encodedPlaintext
  );

  const cipherBytes = new Uint8Array(cipherBuffer);
  const digestBuffer = await subtle.digest("SHA-256", cipherBytes);
  const payloadSha256 = bytesToHex(new Uint8Array(digestBuffer));

  return {
    category,
    algorithm: "AES-256-GCM",
    kdf: "PBKDF2-SHA256",
    kdf_iterations: iterations,
    salt_b64: bytesToBase64(salt),
    iv_b64: bytesToBase64(iv),
    ciphertext_b64: bytesToBase64(cipherBytes),
    payload_sha256: payloadSha256,
  };
}

export async function decryptVaultNote(
  record: Pick<
    E2EEVaultRecord,
    "salt_b64" | "iv_b64" | "ciphertext_b64" | "kdf_iterations" | "payload_sha256"
  >,
  passphrase: string
): Promise<DecryptedVaultPayload> {
  const subtle = getSubtleCrypto();
  const salt = base64ToBytes(record.salt_b64);
  const iv = base64ToBytes(record.iv_b64);
  const ciphertext = base64ToBytes(record.ciphertext_b64);

  const digestBuffer = await subtle.digest("SHA-256", ciphertext as BufferSource);
  const computedSha256 = bytesToHex(new Uint8Array(digestBuffer));
  if (computedSha256 !== record.payload_sha256) {
    throw new Error("Integritas ciphertext tidak valid: digest SHA-256 tidak cocok.");
  }

  const key = await deriveAesKey(passphrase, salt, record.kdf_iterations);

  try {
    const plainBuffer = await subtle.decrypt(
      {
        name: "AES-GCM",
        iv: iv as BufferSource,
        tagLength: 128,
      },
      key,
      ciphertext as BufferSource
    );
    const decoded = new TextDecoder().decode(plainBuffer);
    return JSON.parse(decoded) as DecryptedVaultPayload;
  } catch {
    throw new Error(
      "Dekripsi gagal: frasa sandi tidak cocok atau autentikasi tag AES-256-GCM ditolak."
    );
  }
}
