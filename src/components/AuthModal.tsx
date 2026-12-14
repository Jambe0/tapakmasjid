"use client";

import { useEffect, useState } from "react";
import type { AccountPublic, StorageMode } from "@/types/amanah";

interface AuthModalProps {
  open: boolean;
  storageMode: StorageMode;
  evaluatorMode: boolean;
  onClose: () => void;
  onAuthenticated: (account: AccountPublic) => void;
}

const DEMO_ACCOUNTS: Array<{ pseudonym: string; label: string }> = [
  { pseudonym: "jamaah_demo", label: "Jamaah" },
  { pseudonym: "takmir_amanah", label: "Takmir" },
  { pseudonym: "bendahara_amanah", label: "Bendahara" },
  { pseudonym: "auditor_amanah", label: "Pengawas" },
];

export default function AuthModal({
  open,
  storageMode,
  evaluatorMode,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [pseudonym, setPseudonym] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [retentionDays, setRetentionDays] = useState(365);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(ev: KeyboardEvent) {
      if (ev.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  function resetFields() {
    setPseudonym("");
    setPassword("");
    setShowPassword(false);
    setConsentAccepted(false);
  }

  async function loginWithCredentials(targetPseudonym: string, targetPassword: string) {
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pseudonym: targetPseudonym, password: targetPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Nama panggilan atau kata sandi tidak cocok.");
        return;
      }
      onAuthenticated(data.account as AccountPublic);
      resetFields();
      onClose();
    } catch {
      setErrorMsg("Koneksi terganggu. Coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (mode === "login") {
      await loginWithCredentials(pseudonym, password);
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pseudonym,
          password,
          role: "jamaah",
          retention_days: retentionDays,
          consent_accepted: consentAccepted,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Pendaftaran belum berhasil.");
        return;
      }
      onAuthenticated(data.account as AccountPublic);
      resetFields();
      onClose();
    } catch {
      setErrorMsg("Koneksi terganggu. Coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-modal-title"
      >
        <div className="modal-head">
          <h2 id="auth-modal-title" style={{ fontSize: "1.35rem" }}>
            {mode === "login" ? "Masuk" : "Daftar Akun"}
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={onClose}
            aria-label="Tutup"
          >
            Tutup
          </button>
        </div>

        <div
          className="inline-tabs full-width"
          role="tablist"
          aria-label="Mode akun"
          style={{ marginBottom: "1rem" }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === "login"}
            className="inline-tab-btn"
            onClick={() => {
              setMode("login");
              setErrorMsg(null);
            }}
          >
            Masuk
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "register"}
            className="inline-tab-btn"
            onClick={() => {
              setMode("register");
              setErrorMsg(null);
            }}
          >
            Daftar Baru
          </button>
        </div>

        {errorMsg ? (
          <div className="notice-banner notice-error" role="alert">
            <span>{errorMsg}</span>
          </div>
        ) : null}

        <form className="form-stack" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="auth-pseudonym">Nama Panggilan</label>
            <input
              id="auth-pseudonym"
              type="text"
              value={pseudonym}
              onChange={(ev) => setPseudonym(ev.target.value)}
              placeholder="Contoh: jamaah_cibiru"
              autoComplete="username"
              required
            />
          </div>

          <div className="field">
            <label htmlFor="auth-password">Kata Sandi</label>
            <div className="password-input-wrap">
              <input
                id="auth-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(ev) => setPassword(ev.target.value)}
                placeholder="Minimal 8 karakter"
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                required
              />
              <button
                type="button"
                className="btn btn-ghost btn-small"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-pressed={showPassword}
              >
                {showPassword ? "Sembunyi" : "Lihat"}
              </button>
            </div>
          </div>

          {mode === "register" ? (
            <>
              <div className="field">
                <label htmlFor="auth-retention">Lama Simpan Data</label>
                <select
                  id="auth-retention"
                  value={retentionDays}
                  onChange={(ev) => setRetentionDays(Number(ev.target.value))}
                >
                  <option value={90}>3 Bulan</option>
                  <option value={180}>6 Bulan</option>
                  <option value={365}>1 Tahun</option>
                  <option value={1095}>3 Tahun</option>
                </select>
              </div>

              <label className="checkbox-row" htmlFor="auth-consent">
                <input
                  id="auth-consent"
                  type="checkbox"
                  checked={consentAccepted}
                  onChange={(ev) => setConsentAccepted(ev.target.checked)}
                  required
                />
                <span>Hanya simpan nama panggilan, peran, dan catatan terkunci saya.</span>
              </label>
            </>
          ) : null}

          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? "Memproses..." : mode === "login" ? "Masuk" : "Buat Akun Jamaah"}
          </button>
        </form>

        {storageMode === "local_sandbox" && mode === "login" ? (
          <details className="clean-disclosure inline-disclosure" open={evaluatorMode}>
            <summary>Gunakan Akun Contoh (Demo)</summary>
            <div className="disclosure-body">
              <div className="demo-grid">
                {DEMO_ACCOUNTS.map((item) => (
                  <button
                    key={item.pseudonym}
                    type="button"
                    className="btn btn-secondary btn-small"
                    disabled={submitting}
                    onClick={() => void loginWithCredentials(item.pseudonym, "Amanah2026!")}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </details>
        ) : null}
      </div>
    </div>
  );
}
