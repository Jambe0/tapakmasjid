"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  AccountPublic,
  DecryptedVaultPayload,
  E2EEVaultRecord,
  VaultCategory,
} from "@/types/amanah";
import { decryptVaultNote, encryptVaultNote } from "@/lib/crypto/clientVault";
import { formatDateId, VAULT_CATEGORY_LABELS } from "@/lib/mosque/formatters";

interface VaultE2EEConsoleProps {
  account: AccountPublic | null;
  evaluatorMode: boolean;
  onOpenAuth: () => void;
}

export default function VaultE2EEConsole({
  account,
  evaluatorMode,
  onOpenAuth,
}: VaultE2EEConsoleProps) {
  const [records, setRecords] = useState<E2EEVaultRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [category, setCategory] = useState<VaultCategory>("konsultasi_syariah");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [encryptPassphrase, setEncryptPassphrase] = useState("");
  const [showEncryptKey, setShowEncryptKey] = useState(false);
  const [saving, setSaving] = useState(false);

  const [unlockPassphrase, setUnlockPassphrase] = useState("");
  const [showUnlockKey, setShowUnlockKey] = useState(false);
  const [unlockingAll, setUnlockingAll] = useState(false);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, DecryptedVaultPayload>>({});
  const [decryptErrors, setDecryptErrors] = useState<Record<string, string>>({});

  const fetchVault = useCallback(async () => {
    if (!account) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/vault");
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal memuat catatan.");
        return;
      }
      setRecords(data.records as E2EEVaultRecord[]);
    } catch {
      setError("Koneksi terganggu.");
    } finally {
      setLoading(false);
    }
  }, [account]);

  useEffect(() => {
    if (account) {
      void fetchVault();
    } else {
      setRecords([]);
      setDecryptedMap({});
      setDecryptErrors({});
    }
  }, [account, fetchVault]);

  function fillExampleNote() {
    setCategory("catatan_infaq_pribadi");
    setTitle("Titipan Sedekah Beras Pekan Depan");
    setBody(
      "Siapkan 15 kg beras dari penghasilan bulan ini untuk tetangga lansia di RW 04, titipkan tanpa nama."
    );
    if (!encryptPassphrase) {
      setEncryptPassphrase("KunciAmanah2026!");
    }
  }

  async function handleEncryptAndSave(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setError(null);
    setStatusMessage(null);
    setSaving(true);

    try {
      const envelope = await encryptVaultNote({
        category,
        title,
        body,
        passphrase: encryptPassphrase,
      });

      const res = await fetch("/api/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(envelope),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Gagal menyimpan catatan.");
        return;
      }

      setTitle("");
      setBody("");
      setUnlockPassphrase(encryptPassphrase);
      setStatusMessage("Catatan dikunci dan disimpan.");
      await fetchVault();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mengunci catatan.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDecryptSingle(record: E2EEVaultRecord) {
    if (!unlockPassphrase) {
      setDecryptErrors((prev) => ({
        ...prev,
        [record.id]: "Isi kata kunci terlebih dahulu.",
      }));
      return;
    }

    setDecryptErrors((prev) => {
      const next = { ...prev };
      delete next[record.id];
      return next;
    });

    try {
      const plain = await decryptVaultNote(record, unlockPassphrase);
      setDecryptedMap((prev) => ({ ...prev, [record.id]: plain }));
    } catch {
      setDecryptedMap((prev) => {
        const next = { ...prev };
        delete next[record.id];
        return next;
      });
      setDecryptErrors((prev) => ({
        ...prev,
        [record.id]: "Kata kunci tidak cocok.",
      }));
    }
  }

  async function handleDecryptAll() {
    if (!unlockPassphrase) {
      setError("Isi kata kunci terlebih dahulu.");
      return;
    }
    setUnlockingAll(true);
    setError(null);
    let opened = 0;
    for (const rec of records) {
      try {
        const plain = await decryptVaultNote(rec, unlockPassphrase);
        setDecryptedMap((prev) => ({ ...prev, [rec.id]: plain }));
        setDecryptErrors((prev) => {
          const next = { ...prev };
          delete next[rec.id];
          return next;
        });
        opened += 1;
      } catch {
        setDecryptErrors((prev) => ({
          ...prev,
          [rec.id]: "Kata kunci tidak cocok.",
        }));
      }
    }
    if (opened > 0) {
      setStatusMessage(`${opened} catatan terbuka.`);
    }
    setUnlockingAll(false);
  }

  function handleLockSingle(id: string) {
    setDecryptedMap((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  function handleLockAll() {
    setDecryptedMap({});
    setDecryptErrors({});
  }

  async function handleDeleteRecord(id: string) {
    setError(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/vault/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menghapus catatan.");
        return;
      }
      handleLockSingle(id);
      setStatusMessage("Catatan dihapus.");
      await fetchVault();
    } catch {
      setError("Koneksi terganggu.");
    }
  }

  if (!account) {
    return (
      <section className="surface" aria-labelledby="vault-gate-heading">
        <div className="page-header" style={{ marginBottom: 0 }}>
          <div>
            <h1 id="vault-gate-heading" className="page-title">
              Catatan Pribadi
            </h1>
            <p className="page-sub">
              Masuk untuk menyimpan catatan ibadah atau konsultasi yang hanya bisa Anda buka.
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={onOpenAuth}>
            Masuk / Daftar
          </button>
        </div>
      </section>
    );
  }

  const unlockedCount = Object.keys(decryptedMap).length;

  return (
    <div>
      <header className="page-header">
        <div>
          <h1 className="page-title">Catatan Pribadi</h1>
          <p className="page-sub">
            Dikunci di perangkat Anda dan hanya terbuka dengan kata kunci Anda sendiri.
          </p>
        </div>
      </header>

      {error ? (
        <div className="notice-banner notice-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setError(null)}>
            Tutup
          </button>
        </div>
      ) : null}

      {statusMessage ? (
        <div className="notice-banner" role="status">
          <span>{statusMessage}</span>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => setStatusMessage(null)}
          >
            Tutup
          </button>
        </div>
      ) : null}

      <div className="split-equal">
        <section className="surface" aria-labelledby="composer-heading">
          <div className="surface-head">
            <h2 id="composer-heading">Tulis Catatan</h2>
            {evaluatorMode ? (
              <button type="button" className="btn btn-ghost btn-small" onClick={fillExampleNote}>
                Isi Contoh
              </button>
            ) : null}
          </div>

          <form className="form-stack" onSubmit={handleEncryptAndSave}>
            <div className="field">
              <label htmlFor="vault-category">Kategori</label>
              <select
                id="vault-category"
                value={category}
                onChange={(ev) => setCategory(ev.target.value as VaultCategory)}
              >
                <option value="konsultasi_syariah">Konsultasi Syariah</option>
                <option value="catatan_infaq_pribadi">Infaq & Zakat</option>
                <option value="amanah_keluarga">Amanah Keluarga</option>
                <option value="pengingat_ibadah">Pengingat Ibadah</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="vault-title">Judul</label>
              <input
                id="vault-title"
                type="text"
                value={title}
                onChange={(ev) => setTitle(ev.target.value)}
                placeholder="Judul catatan"
                required
              />
            </div>

            <div className="field">
              <label htmlFor="vault-body">Isi</label>
              <textarea
                id="vault-body"
                value={body}
                onChange={(ev) => setBody(ev.target.value)}
                placeholder="Tulis di sini..."
                required
              />
            </div>

            <div className="field">
              <label htmlFor="vault-passphrase">Kata Kunci Pengaman</label>
              <div className="password-input-wrap">
                <input
                  id="vault-passphrase"
                  type={showEncryptKey ? "text" : "password"}
                  value={encryptPassphrase}
                  onChange={(ev) => setEncryptPassphrase(ev.target.value)}
                  placeholder="Minimal 8 karakter"
                  required
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onClick={() => setShowEncryptKey((prev) => !prev)}
                  aria-pressed={showEncryptKey}
                >
                  {showEncryptKey ? "Sembunyi" : "Lihat"}
                </button>
              </div>
            </div>

            <div>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? "Mengunci..." : "Kunci & Simpan"}
              </button>
            </div>
          </form>
        </section>

        <section className="surface" aria-labelledby="vault-list-heading">
          <div className="surface-head">
            <h2 id="vault-list-heading">Tersimpan ({records.length})</h2>
            {unlockedCount > 0 ? (
              <button type="button" className="btn btn-ghost btn-small" onClick={handleLockAll}>
                Kunci Semua
              </button>
            ) : null}
          </div>

          <div className="unlock-bar">
            <div className="field" style={{ marginBottom: records.length > 0 ? "0.75rem" : 0 }}>
              <label htmlFor="unlock-passphrase">Kata Kunci untuk Membuka</label>
              <div className="password-input-wrap">
                <input
                  id="unlock-passphrase"
                  type={showUnlockKey ? "text" : "password"}
                  value={unlockPassphrase}
                  onChange={(ev) => setUnlockPassphrase(ev.target.value)}
                  placeholder="Masukkan kata kunci"
                />
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onClick={() => setShowUnlockKey((prev) => !prev)}
                  aria-pressed={showUnlockKey}
                >
                  {showUnlockKey ? "Sembunyi" : "Lihat"}
                </button>
              </div>
            </div>

            {records.length > 0 ? (
              <button
                type="button"
                className="btn btn-secondary btn-small"
                disabled={unlockingAll}
                onClick={() => void handleDecryptAll()}
              >
                {unlockingAll ? "Membuka..." : "Buka Semua"}
              </button>
            ) : null}
          </div>

          {loading ? (
            <div className="loading-state" role="status">
              Memuat catatan...
            </div>
          ) : records.length === 0 ? (
            <div className="empty-state">
              <h3>Belum ada catatan</h3>
            </div>
          ) : (
            <div>
              {records.map((rec) => {
                const decrypted = decryptedMap[rec.id];
                const decErr = decryptErrors[rec.id];
                return (
                  <article key={rec.id} className="note-entry">
                    <div className="note-entry-head">
                      <div className="action-row" style={{ gap: "0.5rem" }}>
                        <span className="category-text">{VAULT_CATEGORY_LABELS[rec.category]}</span>
                        <span className={decrypted ? "status-text is-ok" : "status-text"}>
                          <svg
                            className="icon-inline"
                            style={{ width: "13px", height: "13px" }}
                            viewBox="0 0 16 16"
                            fill="none"
                            aria-hidden="true"
                          >
                            {decrypted ? (
                              <path
                                d="M5 7V5a3 3 0 0 1 5.6-1.5M3.5 7h9a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"
                                stroke="currentColor"
                                strokeWidth="1.4"
                                strokeLinecap="round"
                              />
                            ) : (
                              <path
                                d="M5 7V5a3 3 0 0 1 6 0v2M3.5 7h9a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"
                                stroke="currentColor"
                                strokeWidth="1.4"
                                strokeLinecap="round"
                              />
                            )}
                          </svg>
                          <span>{decrypted ? "Terbuka" : "Terkunci"}</span>
                        </span>
                        <span className="field-hint">· {formatDateId(rec.created_at)}</span>
                      </div>

                      <div className="action-row">
                        {decrypted ? (
                          <button
                            type="button"
                            className="btn btn-ghost btn-small"
                            onClick={() => handleLockSingle(rec.id)}
                          >
                            Kunci
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-secondary btn-small"
                            onClick={() => handleDecryptSingle(rec)}
                          >
                            Buka
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-small"
                          onClick={() => handleDeleteRecord(rec.id)}
                        >
                          Hapus
                        </button>
                      </div>
                    </div>

                    {decrypted ? (
                      <div className="note-body-open">
                        <h3>{decrypted.title}</h3>
                        <p style={{ whiteSpace: "pre-wrap", fontSize: "0.92rem" }}>
                          {decrypted.body}
                        </p>
                      </div>
                    ) : decErr ? (
                      <p style={{ color: "var(--danger)", fontSize: "0.86rem" }} role="alert">
                        {decErr}
                      </p>
                    ) : null}

                    {evaluatorMode ? (
                      <details className="clean-disclosure inline-disclosure">
                        <summary>Bukti Teknis Enkripsi (Basis Data)</summary>
                        <div className="disclosure-body">
                          <p className="mono">
                            {rec.algorithm} · {rec.kdf} ({rec.kdf_iterations} iterasi)
                          </p>
                          <p className="mono">IV: {rec.iv_b64}</p>
                          <p className="mono">Salt: {rec.salt_b64}</p>
                          <p className="mono">
                            Ciphertext: {rec.ciphertext_b64.slice(0, 80)}
                            {rec.ciphertext_b64.length > 80 ? "..." : ""}
                          </p>
                          <p className="mono">SHA-256: {rec.payload_sha256}</p>
                        </div>
                      </details>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
