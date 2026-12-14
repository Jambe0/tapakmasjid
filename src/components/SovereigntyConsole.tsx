"use client";

import { useCallback, useEffect, useState } from "react";
import type { AccountPublic, SovereigntyAccessReport } from "@/types/amanah";
import {
  formatAuditAction,
  formatAuditDecision,
  formatDateTimeId,
  ROLE_LABELS,
} from "@/lib/mosque/formatters";

interface SovereigntyConsoleProps {
  account: AccountPublic | null;
  evaluatorMode: boolean;
  onOpenAuth: () => void;
  onAccountUpdated: (account: AccountPublic) => void;
  onAccountErased: (message: string) => void;
}

const RETENTION_PRESETS = [
  { days: 90, label: "3 Bulan" },
  { days: 180, label: "6 Bulan" },
  { days: 365, label: "1 Tahun" },
  { days: 1095, label: "3 Tahun" },
];

const NEVER_COLLECTED_FIELDS = [
  "Nomor KTP",
  "Lokasi GPS",
  "Alamat Rumah",
  "No. HP / WA",
  "Identitas Perangkat",
  "Pelacak Iklan",
];

export default function SovereigntyConsole({
  account,
  evaluatorMode,
  onOpenAuth,
  onAccountUpdated,
  onAccountErased,
}: SovereigntyConsoleProps) {
  const [report, setReport] = useState<SovereigntyAccessReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [retentionInput, setRetentionInput] = useState(365);
  const [savingRetention, setSavingRetention] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [erasePassword, setErasePassword] = useState("");
  const [showErasePwd, setShowErasePwd] = useState(false);
  const [erasePhrase, setErasePhrase] = useState("");
  const [erasing, setErasing] = useState(false);

  const loadAccessReport = useCallback(async () => {
    if (!account) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/sovereignty/access");
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal memuat data.");
        return;
      }
      const typed = data as SovereigntyAccessReport;
      setReport(typed);
      setRetentionInput(typed.account.retention_days);
    } catch {
      setError("Koneksi terganggu.");
    } finally {
      setLoading(false);
    }
  }, [account]);

  useEffect(() => {
    if (account) {
      void loadAccessReport();
    } else {
      setReport(null);
    }
  }, [account, loadAccessReport]);

  async function saveRetention(days: number) {
    setSavingRetention(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/sovereignty/retention", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ retention_days: days }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal menyimpan lama simpan.");
        return;
      }
      setRetentionInput(days);
      onAccountUpdated(data.account as AccountPublic);
      setStatusMsg(`Lama simpan diperbarui menjadi ${days} hari.`);
      await loadAccessReport();
    } catch {
      setError("Koneksi terganggu.");
    } finally {
      setSavingRetention(false);
    }
  }

  async function handleExportData() {
    setExporting(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/sovereignty/export");
      if (!res.ok) {
        const errData = await res.json();
        setError(errData.error || "Gagal mengunduh salinan data.");
        return;
      }
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="([^"]+)"/);
      const filename = match?.[1] || "salinan-data-tapakmasjid.json";

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setStatusMsg("Salinan data pribadi Anda berhasil diunduh.");
      await loadAccessReport();
    } catch {
      setError("Gagal mengunduh salinan data.");
    } finally {
      setExporting(false);
    }
  }

  async function handleEraseAccount(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    setErasing(true);
    setError(null);
    try {
      const res = await fetch("/api/sovereignty/erase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: erasePassword,
          confirmation_phrase: erasePhrase,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Penghapusan akun belum berhasil.");
        return;
      }
      setErasePassword("");
      setErasePhrase("");
      onAccountErased("Akun dan seluruh catatan pribadi Anda sudah dihapus permanen.");
    } catch {
      setError("Koneksi terganggu.");
    } finally {
      setErasing(false);
    }
  }

  if (!account) {
    return (
      <section className="surface" aria-labelledby="sov-gate-heading">
        <div className="page-header" style={{ marginBottom: 0 }}>
          <div>
            <h1 id="sov-gate-heading" className="page-title">
              Data Saya
            </h1>
            <p className="page-sub">
              Masuk untuk melihat data tersimpan, mengunduh salinan, atau menghapus akun Anda.
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={onOpenAuth}>
            Masuk / Daftar
          </button>
        </div>
      </section>
    );
  }

  if (loading && !report) {
    return (
      <div className="loading-state" role="status">
        Memuat data akun...
      </div>
    );
  }

  return (
    <div>
      <section className="mihrab-band" aria-label="Ringkasan kendali data pribadi">
        <div className="mihrab-anchor">
          <div>
            <div className="mihrab-eyebrow" style={{ marginTop: 0 }}>
              Kendali Data Pribadi
            </div>
            <h1 className="mihrab-hero-name" style={{ marginTop: "0.3rem" }}>
              {account.pseudonym}
            </h1>
            <p className="mihrab-hero-meta">
              Peran {ROLE_LABELS[account.role]}
              {evaluatorMode && report
                ? ` · ${report.storage_mode === "supabase" ? "Supabase" : "Sandbox Lokal"}`
                : ""}
            </p>
          </div>
          <div>
            <button
              type="button"
              className="btn btn-on-hero"
              onClick={handleExportData}
              disabled={exporting}
            >
              {exporting ? "Menyiapkan..." : "Unduh Salinan Data"}
            </button>
          </div>
        </div>

        <div className="mihrab-daylight">
          <div className="mihrab-daylight-head">
            <strong>Ringkasan Data Tersimpan</strong>
            <span>Hak Akses &amp; Portabilitas</span>
          </div>
          {report ? (
            <div className="metric-grid-3">
              <div className="metric-cell">
                <span className="stat-val">{report.vault_summary.record_count}</span>
                <span className="stat-lbl">Catatan terkunci</span>
              </div>
              <div className="metric-cell">
                <span className="stat-val">{report.account.retention_days} hr</span>
                <span className="stat-lbl">Lama simpan</span>
              </div>
              <div className="metric-cell">
                <span className="stat-val is-positive">0</span>
                <span className="stat-lbl">Data KTP &amp; GPS</span>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {error ? (
        <div className="notice-banner notice-error" role="alert">
          <span>{error}</span>
          <button type="button" className="btn btn-ghost btn-small" onClick={loadAccessReport}>
            Muat Ulang
          </button>
        </div>
      ) : null}

      {statusMsg ? (
        <div className="notice-banner" role="status">
          <span>{statusMsg}</span>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => setStatusMsg(null)}
          >
            Tutup
          </button>
        </div>
      ) : null}

      {report ? (
        <>
          <div className="split-equal">
            <section className="surface" aria-labelledby="never-collected-heading">
              <div className="surface-head">
                <h2 id="never-collected-heading">Tidak Pernah Diminta</h2>
                <span className="surface-meta">Minimisasi data</span>
              </div>
              <p className="plain-list-inline">{NEVER_COLLECTED_FIELDS.join(" · ")}</p>
            </section>

            <section className="surface" aria-labelledby="retention-heading">
              <div className="surface-head">
                <h2 id="retention-heading">Lama Simpan Data</h2>
                <span className="surface-meta">{report.account.retention_days} hari</span>
              </div>

              <div className="inline-tabs" role="group" aria-label="Pilihan lama simpan">
                {RETENTION_PRESETS.map((preset) => (
                  <button
                    key={preset.days}
                    type="button"
                    className="inline-tab-btn"
                    aria-pressed={retentionInput === preset.days}
                    disabled={savingRetention}
                    onClick={() => void saveRetention(preset.days)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <details className="clean-disclosure inline-disclosure">
                <summary>Atur Jumlah Hari Lainnya</summary>
                <div className="disclosure-body">
                  <form
                    className="password-input-wrap"
                    onSubmit={(ev) => {
                      ev.preventDefault();
                      void saveRetention(Number(retentionInput));
                    }}
                  >
                    <label htmlFor="retention-days-input" className="sr-only">
                      Jumlah hari
                    </label>
                    <input
                      id="retention-days-input"
                      type="number"
                      min={30}
                      max={1825}
                      value={retentionInput}
                      onChange={(ev) => setRetentionInput(Number(ev.target.value))}
                      required
                    />
                    <button
                      type="submit"
                      className="btn btn-secondary btn-small"
                      disabled={savingRetention}
                    >
                      Simpan
                    </button>
                  </form>
                </div>
              </details>
            </section>
          </div>

          <section className="surface section-band" aria-labelledby="personal-audit-heading">
            <div className="surface-head">
              <h2 id="personal-audit-heading">Riwayat Aktivitas Saya</h2>
              <span className="surface-meta">{report.recent_personal_audit.length} catatan</span>
            </div>

            {report.recent_personal_audit.length === 0 ? (
              <div className="empty-state">
                <h3>Belum ada aktivitas</h3>
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Waktu</th>
                      <th scope="col">Aktivitas</th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.recent_personal_audit.map((log) => (
                      <tr key={log.id}>
                        <td className="mono-nowrap">{formatDateTimeId(log.created_at)}</td>
                        <td>
                          <strong>{formatAuditAction(log.action)}</strong>
                          {evaluatorMode ? (
                            <div className="field-hint mono">{log.action}</div>
                          ) : null}
                        </td>
                        <td>
                          <span
                            className={
                              log.decision === "ALLOW"
                                ? "status-text is-ok"
                                : log.decision === "ERASE"
                                  ? "status-text is-accent"
                                  : "status-text is-blocked"
                            }
                          >
                            {formatAuditDecision(log.decision)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section aria-labelledby="erasure-heading">
            <details className="clean-disclosure">
              <summary style={{ color: "var(--danger)" }}>Hapus Akun Permanen</summary>
              <div className="disclosure-body">
                <h2 id="erasure-heading" className="sr-only">
                  Hapus Akun Permanen
                </h2>
                <p className="field-hint" style={{ marginBottom: "0.9rem" }}>
                  Menghapus akun dan seluruh catatan pribadi Anda secara permanen. Laporan kas
                  masjid tidak ikut terhapus.
                </p>
                <form className="form-stack" onSubmit={handleEraseAccount}>
                  <div className="form-row">
                    <div className="field">
                      <label htmlFor="erase-password">Kata Sandi</label>
                      <div className="password-input-wrap">
                        <input
                          id="erase-password"
                          type={showErasePwd ? "text" : "password"}
                          value={erasePassword}
                          onChange={(ev) => setErasePassword(ev.target.value)}
                          placeholder="Kata sandi akun"
                          required
                        />
                        <button
                          type="button"
                          className="btn btn-ghost btn-small"
                          onClick={() => setShowErasePwd((prev) => !prev)}
                          aria-pressed={showErasePwd}
                        >
                          {showErasePwd ? "Sembunyi" : "Lihat"}
                        </button>
                      </div>
                    </div>
                    <div className="field">
                      <label htmlFor="erase-phrase">Ketik: HAPUS AMANAH SAYA</label>
                      <input
                        id="erase-phrase"
                        type="text"
                        value={erasePhrase}
                        onChange={(ev) => setErasePhrase(ev.target.value)}
                        placeholder="HAPUS AMANAH SAYA"
                        required
                      />
                    </div>
                  </div>
                  <div>
                    <button type="submit" className="btn btn-danger" disabled={erasing}>
                      {erasing ? "Menghapus..." : "Hapus Permanen"}
                    </button>
                  </div>
                </form>
              </div>
            </details>
          </section>
        </>
      ) : null}
    </div>
  );
}
